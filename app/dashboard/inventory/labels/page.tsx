export const dynamic = "force-dynamic";

import { requirePagePermission } from "@/lib/permissions-server";
import { prisma } from "@/lib/prisma";
import type { InventoryItemRow } from "../types";
import LabelSheetClient from "./LabelSheetClient";

/* =====================================================================
   Printable QR labels
   ---------------------------------------------------------------------
   Reached from the logistics page with either ?ids=a,b,c (the rows the
   cadet ticked) or ?all=1. Viewing labels needs only view permission:
   printing a sheet changes nothing, and the cadet who has to physically
   stick them on things is often not the one with edit rights.
===================================================================== */

/** A ream is 500 sheets. Nobody is printing more labels than this at once. */
const MAX_LABELS = 600;

export const metadata = { title: "Print labels" };

export default async function LabelsPage({
  searchParams
}: {
  searchParams: Promise<{ ids?: string; all?: string }>;
}) {
  await requirePagePermission("inventory", "view");
  const { ids, all } = await searchParams;

  const idList = (ids ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, MAX_LABELS);

  const items =
    idList.length > 0
      ? await prisma.inventoryItem.findMany({ where: { id: { in: idList } }, orderBy: { serial: "asc" } })
      : all === "1"
        ? await prisma.inventoryItem.findMany({ orderBy: { serial: "asc" }, take: MAX_LABELS })
        : [];

  const rows: InventoryItemRow[] = items.map((i) => ({
    id: i.id,
    serial: i.serial,
    serialAssigned: i.serialAssigned,
    name: i.name,
    category: i.category,
    sku: i.sku,
    quantity: i.quantity,
    condition: i.condition,
    status: i.status,
    statusChangedAt: i.statusChangedAt ? i.statusChangedAt.toISOString() : null,
    location: i.location,
    assignedTo: i.assignedTo,
    notes: i.notes
  }));

  return <LabelSheetClient items={rows} truncated={all === "1" && items.length === MAX_LABELS} />;
}
