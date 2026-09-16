export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePagePermission } from "@/lib/permissions-server";
import { canEdit } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { normalizeSerial } from "@/lib/serial";
import type { InventoryItemRow } from "../../types";
import ItemDetailClient from "./ItemDetailClient";

/* =====================================================================
   The page a QR label resolves to.
   ---------------------------------------------------------------------
   Scanned with a phone's own camera app, this is where the cadet lands:
   what the thing is, where it lives, who has it, and — if they're
   allowed — the two buttons that matter.
===================================================================== */

export default async function InventoryItemPage({ params }: { params: Promise<{ serial: string }> }) {
  const session = await requirePagePermission("inventory", "view");
  const editable = canEdit(session.user.roles, "inventory");

  const { serial: rawSerial } = await params;
  const serial = normalizeSerial(decodeURIComponent(rawSerial));
  if (!serial) notFound();

  const item = await prisma.inventoryItem.findUnique({ where: { serial } });
  if (!item) return <UnknownSerial serial={serial} />;

  const row: InventoryItemRow = {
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

  // Movement history for this item, newest first. The activity log is
  // append-only and already records every check-in/out with the serial,
  // so this is a read of something the app was writing anyway.
  const history = await prisma.activityLog.findMany({
    where: { targetType: "InventoryItem", targetId: item.id },
    orderBy: { createdAt: "desc" },
    take: 25,
    include: { user: { select: { name: true, email: true } } }
  });

  const events = history.map((entry) => ({
    id: entry.id,
    action: entry.action,
    at: entry.createdAt.toISOString(),
    by: entry.user?.name ?? entry.user?.email ?? "Someone",
    holder: readHolder(entry.metadata)
  }));

  return <ItemDetailClient item={row} canEdit={editable} events={events} />;
}

function readHolder(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object") return null;
  const value = (metadata as Record<string, unknown>).assignedTo;
  return typeof value === "string" && value.trim() ? value : null;
}

function UnknownSerial({ serial }: { serial: string }) {
  return (
    <div className="dash-page">
      <h1 className="dash-page__title">Unknown label</h1>
      <p className="dash-page__subtitle">
        Nothing in the property book carries serial <code>{serial}</code>. The item may have been deleted, or the label may
        belong to another unit.
      </p>
      <div className="content-block__actions">
        <Link className="btn-small btn-small--primary" href="/dashboard/inventory">
          Back to logistics
        </Link>
      </div>
    </div>
  );
}
