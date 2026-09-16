"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { assertPagePermission } from "@/lib/permissions-server";
import { logActivity } from "@/lib/activity-log";
import {
  expandSerialBase,
  formatAutoSerial,
  isValidSerial,
  normalizeSerial,
  serialProblem
} from "@/lib/serial";
import type { InventoryItemRow } from "./types";

export type InventoryItemInput = {
  name: string;
  category: string;
  sku: string;
  quantity: number;
  condition: string;
  location: string;
  assignedTo: string;
  notes: string;
};

export type CreateInventoryInput = InventoryItemInput & {
  /** Blank means "assign the next number from the sequence". */
  serial: string;
  /**
   * How many individually serialized rows to create. 1 makes a single
   * row; higher makes that many rows of quantity 1, each with its own
   * serial and its own QR label.
   */
  unitCount: number;
};

/**
 * Serial collisions and malformed tags are ordinary outcomes of a supply
 * cadet typing a number, not exceptions — so they come back as values.
 * Throwing would work locally and then get redacted to "an error
 * occurred" in the production build, which is exactly the message that
 * helps nobody standing at a supply closet.
 */
export type SaveResult<T> = { ok: true; value: T } | { ok: false; error: string };

/** Nothing sane needs more than this in one go, and it bounds the loop. */
const MAX_BATCH = 100;

/** Thrown internally; converted to a SaveResult at the action boundary. */
class SerialError extends Error {}

type ItemRecord = Prisma.InventoryItemGetPayload<Record<string, never>>;

function toRow(item: ItemRecord): InventoryItemRow {
  return {
    id: item.id,
    serial: item.serial,
    serialAssigned: item.serialAssigned,
    name: item.name,
    category: item.category,
    sku: item.sku,
    quantity: item.quantity,
    condition: item.condition,
    status: item.status,
    statusChangedAt: item.statusChangedAt ? item.statusChangedAt.toISOString() : null,
    location: item.location,
    assignedTo: item.assignedTo,
    notes: item.notes
  };
}

/**
 * Next number from the Postgres sequence.
 *
 * A sequence rather than MAX(serial) + 1: two cadets checking in stock
 * at the same time would race on the latter and either collide on the
 * unique index or, worse, silently reuse a tag that is already on a
 * shelf. nextval() is atomic and never returns the same value twice,
 * even through the connection pooler.
 */
async function nextSequenceSerial(): Promise<string> {
  const rows = await prisma.$queryRaw<{ value: bigint }[]>`
    SELECT nextval('inventory_serial_seq') AS value
  `;
  return formatAutoSerial(Number(rows[0].value));
}

/**
 * `count` serials that are free right now.
 *
 * The sequence is monotonic but not collision-proof on its own: a
 * hand-assigned serial can sit on a number the sequence has not reached
 * yet ("OH20221-000500", typed in on day one). So each candidate is
 * checked and a taken one is skipped rather than failing the create. The
 * attempt ceiling stops a pathological database — someone hand-assigning
 * a thousand sequential tags — from spinning forever.
 */
async function allocateSequenceSerials(count: number): Promise<string[]> {
  const serials: string[] = [];
  let attempts = 0;
  const ceiling = count + 50;

  while (serials.length < count && attempts < ceiling) {
    attempts++;
    const candidate = await nextSequenceSerial();
    const taken = await prisma.inventoryItem.findUnique({ where: { serial: candidate }, select: { id: true } });
    if (!taken) serials.push(candidate);
  }

  if (serials.length < count) {
    throw new SerialError(
      "Could not find free serial numbers to assign — hand-assigned numbers are colliding with the automatic ones. Assign these by hand, or tell an admin."
    );
  }

  return serials;
}

/** Turn the create form's serial field into the list of serials to use. */
async function resolveSerials(rawSerial: string, unitCount: number): Promise<{ serials: string[]; assigned: boolean }> {
  const count = Math.min(Math.max(Math.trunc(unitCount) || 1, 1), MAX_BATCH);
  const base = normalizeSerial(rawSerial ?? "");

  if (!base) {
    return { serials: await allocateSequenceSerials(count), assigned: false };
  }

  const problem = serialProblem(rawSerial);
  if (problem) throw new SerialError(problem);

  const serials = expandSerialBase(base, count);

  for (const serial of serials) {
    if (!isValidSerial(serial)) {
      throw new SerialError(`"${serial}" is not a usable serial number.`);
    }
  }

  const duplicates = await prisma.inventoryItem.findMany({
    where: { serial: { in: serials } },
    select: { serial: true },
    orderBy: { serial: "asc" }
  });

  if (duplicates.length > 0) {
    const list = duplicates.map((d) => d.serial).join(", ");
    throw new SerialError(
      duplicates.length === 1
        ? `Serial ${list} is already on another item. Pick a different number.`
        : `Already in use: ${list}. Pick a different starting number.`
    );
  }

  return { serials, assigned: true };
}

function baseData(data: InventoryItemInput) {
  return {
    name: data.name.trim() || "Untitled item",
    category: data.category.trim() || null,
    sku: data.sku.trim() || null,
    condition: data.condition.trim() || null,
    location: data.location.trim() || null,
    assignedTo: data.assignedTo.trim() || null,
    notes: data.notes.trim() || null
  };
}

function quantityOf(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

/**
 * Creates one item, or a numbered run of them.
 *
 * `unitCount > 1` is the case that matters for QR labels: twelve berets
 * arriving as one shipment are twelve physical things that each need
 * their own tag, not one row with quantity 12. Each row comes out with
 * quantity 1 and its own serial.
 */
export async function createInventoryItems(data: CreateInventoryInput): Promise<SaveResult<InventoryItemRow[]>> {
  const session = await assertPagePermission("inventory", "edit");

  let serials: string[];
  let assigned: boolean;
  try {
    ({ serials, assigned } = await resolveSerials(data.serial, data.unitCount));
  } catch (error) {
    if (error instanceof SerialError) return { ok: false, error: error.message };
    throw error;
  }

  const shared = baseData(data);
  const perRowQuantity = serials.length > 1 ? 1 : quantityOf(data.quantity);
  const created: InventoryItemRow[] = [];

  // Sequential creates rather than createMany: createMany does not
  // return the rows, and the client needs them to update its list and
  // print labels without a refetch. Bounded by MAX_BATCH above.
  for (const serial of serials) {
    try {
      const item = await prisma.inventoryItem.create({
        data: {
          ...shared,
          serial,
          serialAssigned: assigned,
          quantity: perRowQuantity,
          status: "checked_in",
          statusChangedAt: new Date()
        }
      });
      created.push(toRow(item));
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;

      // Someone claimed the serial between the check above and here.
      // Report what did get created rather than pretending the whole
      // batch failed — those rows are real and about to be labeled.
      await finishCreate(session.user.id, created, assigned);
      return {
        ok: false,
        error:
          created.length > 0
            ? `Serial ${serial} was taken while this batch was saving. ${created.length} item${created.length === 1 ? "" : "s"} were created — add the rest with a different starting number.`
            : `Serial ${serial} was taken a moment ago. Try again.`
      };
    }
  }

  await finishCreate(session.user.id, created, assigned);
  return { ok: true, value: created };
}

async function finishCreate(userId: string, created: InventoryItemRow[], assigned: boolean) {
  if (created.length === 0) return;
  await logActivity(userId, "inventory-item.created", "InventoryItem", created[0].id, {
    serials: created.map((c) => c.serial),
    count: created.length,
    serialAssigned: assigned
  });
  revalidatePath("/dashboard/inventory");
}

/**
 * Edits an item, optionally re-tagging it.
 *
 * The serial is editable on purpose: a label gets torn off, or an item
 * turns out to already carry an AFJROTC tag that should be the number of
 * record. Changing it is audited, because the old number is printed on
 * something physical that is now wrong — the activity log is how you
 * find out why a label in the closet scans to nothing.
 */
export async function updateInventoryItem(
  id: string,
  data: InventoryItemInput & { serial: string }
): Promise<SaveResult<InventoryItemRow>> {
  const session = await assertPagePermission("inventory", "edit");

  const existing = await prisma.inventoryItem.findUnique({ where: { id }, select: { serial: true } });
  if (!existing) return { ok: false, error: "That item no longer exists." };

  const nextSerial = normalizeSerial(data.serial ?? "");
  const serialChanged = Boolean(nextSerial) && nextSerial !== existing.serial;

  if (serialChanged) {
    const problem = serialProblem(data.serial);
    if (problem) return { ok: false, error: problem };

    const clash = await prisma.inventoryItem.findUnique({ where: { serial: nextSerial }, select: { id: true } });
    if (clash && clash.id !== id) {
      return { ok: false, error: `Serial ${nextSerial} is already on another item.` };
    }
  }

  const item = await prisma.inventoryItem.update({
    where: { id },
    data: {
      ...baseData(data),
      quantity: quantityOf(data.quantity),
      ...(serialChanged ? { serial: nextSerial, serialAssigned: true } : {})
    }
  });

  await logActivity(session.user.id, "inventory-item.updated", "InventoryItem", id, {
    serial: item.serial,
    ...(serialChanged ? { previousSerial: existing.serial } : {})
  });

  revalidatePath("/dashboard/inventory");
  revalidatePath(`/dashboard/inventory/item/${item.serial}`);
  if (serialChanged) revalidatePath(`/dashboard/inventory/item/${existing.serial}`);

  return { ok: true, value: toRow(item) };
}

export async function deleteInventoryItem(id: string) {
  const session = await assertPagePermission("inventory", "edit");
  const item = await prisma.inventoryItem.delete({ where: { id } });
  await logActivity(session.user.id, "inventory-item.deleted", "InventoryItem", id, { serial: item.serial });
  revalidatePath("/dashboard/inventory");
}

/**
 * The status write itself, with no permission or rate-limit check of its
 * own. Both public entry points below gate first; the scanner in
 * particular must not be charged the mutation budget twice for one scan.
 */
async function applyStatus(
  userId: string,
  id: string,
  nextStatus: "checked_in" | "checked_out",
  assignedTo: string
): Promise<InventoryItemRow> {
  const item = await prisma.inventoryItem.update({
    where: { id },
    data: {
      status: nextStatus,
      statusChangedAt: new Date(),
      assignedTo: nextStatus === "checked_out" ? assignedTo.trim() || null : null
    }
  });

  await logActivity(userId, `inventory-item.${nextStatus}`, "InventoryItem", id, {
    serial: item.serial,
    assignedTo: item.assignedTo
  });

  revalidatePath("/dashboard/inventory");
  revalidatePath(`/dashboard/inventory/item/${item.serial}`);
  return toRow(item);
}

/**
 * Moves an item between "checked_in" and "checked_out", stamping
 * `statusChangedAt` with the current time. `assignedTo` records who it
 * went out to, and is cleared on check-in.
 */
export async function setInventoryStatus(
  id: string,
  nextStatus: "checked_in" | "checked_out",
  assignedTo: string
): Promise<InventoryItemRow> {
  const session = await assertPagePermission("inventory", "edit");
  return applyStatus(session.user.id, id, nextStatus, assignedTo);
}

export type ScanResult =
  | { ok: true; item: InventoryItemRow; action: "found" | "checked_in" | "checked_out" }
  | { ok: false; reason: "unknown-serial" | "not-scannable"; serial: string | null };

/**
 * One round trip for the scanner: resolve a serial and, in check-in /
 * check-out mode, act on it immediately.
 *
 * Combined deliberately. Issuing gear at a drill meet means scanning
 * thirty items in a row over school Wi-Fi; a lookup followed by a
 * separate mutation doubles the latency the cadet holding the phone
 * actually feels, and opens a window where the item changed underneath
 * them.
 */
export async function scanSerial(
  rawCode: string,
  mode: "view" | "check_in" | "check_out",
  assignedTo: string
): Promise<ScanResult> {
  const session = await assertPagePermission("inventory", mode === "view" ? "view" : "edit");

  const serial = normalizeSerial(rawCode);
  if (!serial || !isValidSerial(serial)) {
    return { ok: false, reason: "not-scannable", serial: serial || null };
  }

  const item = await prisma.inventoryItem.findUnique({ where: { serial } });
  if (!item) return { ok: false, reason: "unknown-serial", serial };

  if (mode === "view") return { ok: true, item: toRow(item), action: "found" };

  const nextStatus = mode === "check_in" ? "checked_in" : "checked_out";
  const holder = assignedTo.trim() || null;

  // Scanning the same label twice in a burst is normal — a camera
  // scanner fires on every frame it decodes. Re-applying the same status
  // would reset statusChangedAt and bury the real time the item went
  // out, so treat a no-op scan as a lookup.
  if (item.status === nextStatus && (nextStatus === "checked_in" || item.assignedTo === holder)) {
    return { ok: true, item: toRow(item), action: "found" };
  }

  const updated = await applyStatus(session.user.id, item.id, nextStatus, assignedTo);
  return { ok: true, item: updated, action: nextStatus };
}
