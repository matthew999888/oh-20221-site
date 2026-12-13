export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePagePermission } from "@/lib/permissions-server";
import { canEdit } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { normalizeSerial } from "@/lib/serial";
import { inventoryWithCheckouts } from "@/lib/inventory-stock";
import { listCheckoutCadets, toInventoryRow } from "../../inventory-row";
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

  const [item] = await prisma.$transaction([
    prisma.inventoryItem.findUnique({ where: { serial }, include: inventoryWithCheckouts })
  ], { isolationLevel: "RepeatableRead" });
  if (!item) return <UnknownSerial serial={serial} />;

  // Movement history for this item, newest first. The activity log is
  // append-only and already records every check-in/out with the serial,
  // so this is a read of something the app was writing anyway.
  const [history, roster] = await Promise.all([
    prisma.activityLog.findMany({
      where: { targetType: "InventoryItem", targetId: item.id },
      orderBy: { createdAt: "desc" },
      take: 25,
      include: { user: { select: { name: true, email: true } } }
    }),
    editable ? listCheckoutCadets() : []
  ]);

  const events = history.map((entry) => ({
    id: entry.id,
    action: entry.action,
    at: entry.createdAt.toISOString(),
    by: entry.user?.name ?? entry.user?.email ?? "Someone",
    holder: readHolder(entry.metadata),
    quantity: readQuantity(entry.metadata),
    needsAttention: Boolean(entry.metadata && typeof entry.metadata === "object" &&
      "needsAttention" in entry.metadata && entry.metadata.needsAttention === true)
  }));

  return <ItemDetailClient item={toInventoryRow(item)} canEdit={editable} events={events} roster={roster} />;
}

function readHolder(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object") return null;
  const value = (metadata as Record<string, unknown>).assignedTo;
  return typeof value === "string" && value.trim() ? value : null;
}

function readQuantity(metadata: unknown): number | null {
  if (!metadata || typeof metadata !== "object") return null;
  const value = (metadata as Record<string, unknown>).quantity;
  return typeof value === "number" ? value : null;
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
