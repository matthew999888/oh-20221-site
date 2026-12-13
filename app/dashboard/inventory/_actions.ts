"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { assertPagePermission } from "@/lib/permissions-server";
import { logActivity } from "@/lib/activity-log";
import type { CheckoutRecipient } from "@/lib/inventory-recipient";
import {
  InventoryStockError, inventoryStock, inventoryWithCheckouts, lockInventoryItem, recordInventoryMovement,
  type StockMovement
} from "@/lib/inventory-stock";
import {
  expandSerialBase,
  formatAutoSerial,
  isValidSerial,
  normalizeSerial,
  serialProblem
} from "@/lib/serial";
import type { InventoryHandoff, InventoryItemRow } from "./types";
import { toInventoryRow } from "./inventory-row";

export type InventoryItemInput = {
  name: string;
  category: string;
  sku: string;
  quantity: number;
  lowStockThreshold?: number | null;
  size?: string;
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
    lowStockThreshold: data.lowStockThreshold == null ? null : quantityOf(data.lowStockThreshold),
    size: data.size?.trim() || null,
    notes: data.notes.trim() || null
  };
}

function quantityOf(value: number): number {
  return Number.isFinite(value) ? Math.min(2147483647, Math.max(0, Math.trunc(value))) : 0;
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
      created.push(toInventoryRow({ ...item, checkouts: [] }));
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

  let item;
  try {
    item = await prisma.$transaction(async (tx) => {
      const current = await lockInventoryItem(tx, id);
      const stock = inventoryStock(current);
      const quantity = quantityOf(data.quantity);
      if (quantity < stock.checkedOutQuantity + current.needsAttentionQuantity) {
        throw new InventoryStockError("Quantity cannot be less than the total checked out or needing attention.");
      }
      const details = baseData(data);
      if (stock.checkedOutQuantity) details.assignedTo = current.assignedTo;
      // Preserve the number already out if stock is added to an older bulk checkout.
      const legacy = current.checkouts.length ? undefined : stock.checkouts[0];
      if (legacy && quantity !== current.quantity) {
        await tx.inventoryCheckout.create({
          data: { inventoryItemId: id, holder: legacy.holder, quantity: legacy.quantity, checkedOutAt: legacy.checkedOutAt ?? undefined }
        });
      }
      return tx.inventoryItem.update({
        where: { id },
        data: {
          ...details,
          quantity,
          ...(serialChanged ? { serial: nextSerial, serialAssigned: true } : {})
        },
        include: inventoryWithCheckouts
      });
    });
  } catch (error) {
    if (error instanceof InventoryStockError) return { ok: false, error: error.message };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, error: `Serial ${nextSerial} is already on another item.` };
    }
    throw error;
  }

  await logActivity(session.user.id, "inventory-item.updated", "InventoryItem", id, {
    serial: item.serial,
    ...(serialChanged ? { previousSerial: existing.serial } : {})
  });

  revalidatePath("/dashboard/inventory");
  revalidatePath(`/dashboard/inventory/item/${item.serial}`);
  if (serialChanged) revalidatePath(`/dashboard/inventory/item/${existing.serial}`);

  return { ok: true, value: toInventoryRow(item) };
}

export async function deleteInventoryItem(id: string): Promise<SaveResult<null>> {
  const session = await assertPagePermission("inventory", "edit");
  let serial;
  try {
    serial = await prisma.$transaction(async (tx) => {
      const item = await lockInventoryItem(tx, id);
      if (inventoryStock(item).checkedOutQuantity || item.needsAttentionQuantity) {
        throw new InventoryStockError("Check in outstanding copies and resolve damaged stock before deleting the item.");
      }
      await tx.inventoryItem.delete({ where: { id } });
      return item.serial;
    });
  } catch (error) {
    if (error instanceof InventoryStockError) return { ok: false, error: error.message };
    throw error;
  }
  await logActivity(session.user.id, "inventory-item.deleted", "InventoryItem", id, { serial });
  revalidatePath("/dashboard/inventory");
  return { ok: true, value: null };
}

async function applyMovement(
  userId: string,
  id: string,
  movement: StockMovement,
  entryPoint: "detail" | "single" | "scanner",
  scannedSerial?: string
) {
  const outcome = await prisma.$transaction(async (tx) => {
    const item = await lockInventoryItem(tx, id);
    if (scannedSerial && item.serial !== scannedSerial) {
      throw new InventoryStockError("That label has changed. Scan the current label.");
    }
    if (entryPoint !== "detail" && item.quantity > 1) {
      if (entryPoint === "scanner") return { item, action: "manage_stock" as const };
      throw new InventoryStockError("Open the item to choose which copies to check in or out.");
    }
    if (entryPoint === "scanner" && item.status === movement.kind &&
      (movement.kind === "checked_in" || ("rosterEntryId" in movement
        ? item.checkouts[0]?.rosterEntryId === movement.rosterEntryId
        : !item.checkouts[0]?.rosterEntryId && item.assignedTo === movement.holder.trim()))) {
      return { item, action: "found" as const };
    }
    const saved = await recordInventoryMovement(tx, item, movement);
    return { ...saved, action: movement.kind };
  });

  if (outcome.action === "checked_in" || outcome.action === "checked_out") {
    await logMovement(userId, outcome, movement);
  }
  return { item: toInventoryRow(outcome.item), action: outcome.action };
}

async function logMovement(userId: string, saved: Awaited<ReturnType<typeof recordInventoryMovement>>, movement: StockMovement) {
  await logActivity(userId, `inventory-item.${movement.kind}`, "InventoryItem", saved.item.id, {
    serial: saved.item.serial,
    assignedTo: saved.holder,
    rosterEntryId: saved.rosterEntryId,
    quantity: movement.quantity,
    needsAttention: movement.kind === "checked_in" && Boolean(movement.needsAttention)
  });
  revalidatePath("/dashboard/inventory");
  revalidatePath(`/dashboard/inventory/item/${saved.item.serial}`);
}

export async function moveInventoryBatch(lines: { id: string; movement: StockMovement }[]): Promise<SaveResult<{
  items: InventoryItemRow[];
  handoff: InventoryHandoff | null;
}>> {
  const { user } = await assertPagePermission("inventory", "edit");
  if (!lines.length || lines.length > MAX_BATCH) return { ok: false, error: "Choose between 1 and 100 entries." };
  try {
    const results = await prisma.$transaction(async (tx) => {
      const updated = [];
      // All batch requests lock in the same order to avoid deadlocks.
      for (const line of [...lines].sort((a, b) => a.id.localeCompare(b.id))) {
        const item = await lockInventoryItem(tx, line.id);
        try {
          updated.push({ saved: await recordInventoryMovement(tx, item, line.movement), movement: line.movement });
        } catch (error) {
          if (error instanceof InventoryStockError) throw new InventoryStockError(`${item.name}: ${error.message}`);
          throw error;
        }
      }
      return updated;
    }, { timeout: 15000 });
    for (const { saved, movement } of results) await logMovement(user.id, saved, movement);
    const issued = results.filter(({ movement }) => movement.kind === "checked_out");
    return { ok: true, value: {
      items: results.map(({ saved }) => toInventoryRow(saved.item)),
      handoff: issued.length ? {
        issuedAt: issued[0].saved.item.statusChangedAt!.toISOString(),
        issuedBy: user.name ?? "Logistics staff",
        items: issued.map(({ saved, movement }) => ({
          name: saved.item.name, serial: saved.item.serial, size: saved.item.size,
          holder: saved.holder, quantity: movement.quantity
        }))
      } : null
    } };
  } catch (error) {
    if (error instanceof InventoryStockError) return { ok: false, error: error.message };
    throw error;
  }
}

export async function restoreInventoryCopy(id: string): Promise<SaveResult<InventoryItemRow>> {
  const { user } = await assertPagePermission("inventory", "edit");
  try {
    const item = await prisma.$transaction(async (tx) => {
      const current = await lockInventoryItem(tx, id);
      if (current.needsAttentionQuantity < 1) throw new InventoryStockError("No copies need attention.");
      return tx.inventoryItem.update({
        where: { id },
        data: { needsAttentionQuantity: { decrement: 1 } },
        include: inventoryWithCheckouts
      });
    });
    await logActivity(user.id, "inventory-item.restored", "InventoryItem", id, { quantity: 1 });
    revalidatePath("/dashboard/inventory");
    revalidatePath(`/dashboard/inventory/item/${item.serial}`);
    return { ok: true, value: toInventoryRow(item) };
  } catch (error) {
    if (error instanceof InventoryStockError) return { ok: false, error: error.message };
    throw error;
  }
}

function singleMovement(nextStatus: "checked_in" | "checked_out", recipient: CheckoutRecipient | null, checkoutId?: string | null): StockMovement {
  return nextStatus === "checked_out"
    ? { kind: nextStatus, ...(recipient ?? { holder: "" }), quantity: 1 }
    : { kind: nextStatus, quantity: 1, checkoutId };
}

export async function setInventoryStatus(
  id: string,
  nextStatus: "checked_in" | "checked_out",
  recipient: CheckoutRecipient | null,
  checkoutId?: string | null
): Promise<SaveResult<InventoryItemRow>> {
  return moveStock(id, singleMovement(nextStatus, recipient, checkoutId), "single");
}

export async function moveInventoryCopies(id: string, movement: StockMovement): Promise<SaveResult<InventoryItemRow>> {
  return moveStock(id, movement, "detail");
}

async function moveStock(id: string, movement: StockMovement, entryPoint: "detail" | "single"): Promise<SaveResult<InventoryItemRow>> {
  const session = await assertPagePermission("inventory", "edit");
  try {
    const { item } = await applyMovement(session.user.id, id, movement, entryPoint);
    return { ok: true, value: item };
  } catch (error) {
    if (error instanceof InventoryStockError) return { ok: false, error: error.message };
    throw error;
  }
}

export type ScanResult =
  | { ok: true; item: InventoryItemRow; action: "found" | "checked_in" | "checked_out" | "manage_stock" }
  | { ok: false; reason: "unknown-serial" | "not-scannable"; serial: string | null }
  | { ok: false; reason: "stock"; serial: string; error: string };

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
  recipient: CheckoutRecipient | null,
  needsAttention = false
): Promise<ScanResult> {
  const session = await assertPagePermission("inventory", mode === "view" ? "view" : "edit");

  const serial = normalizeSerial(rawCode);
  if (!serial || !isValidSerial(serial)) {
    return { ok: false, reason: "not-scannable", serial: serial || null };
  }

  const [item] = await prisma.$transaction([
    prisma.inventoryItem.findUnique({ where: { serial }, include: inventoryWithCheckouts })
  ], { isolationLevel: "RepeatableRead" });
  if (!item) return { ok: false, reason: "unknown-serial", serial };

  if (mode === "view") return { ok: true, item: toInventoryRow(item), action: "found" };

  const nextStatus = mode === "check_in" ? "checked_in" : "checked_out";
  try {
    const movement = nextStatus === "checked_in"
      ? { kind: nextStatus, quantity: 1, needsAttention } as const
      : singleMovement(nextStatus, recipient);
    const result = await applyMovement(session.user.id, item.id, movement, "scanner", serial);
    return { ok: true, ...result };
  } catch (error) {
    if (error instanceof InventoryStockError) return { ok: false, reason: "stock", serial, error: error.message };
    throw error;
  }
}
