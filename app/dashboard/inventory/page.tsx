export const dynamic = "force-dynamic";

import { requirePagePermission } from "@/lib/permissions-server";
import { canEdit } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import InventoryClient from "./InventoryClient";
import type { InventoryItemRow } from "./types";

export const metadata = { title: "Logistics" };

export default async function InventoryPage() {
  const session = await requirePagePermission("inventory", "view");
  const editable = canEdit(session.user.roles, "inventory");

  // Serial order, not name order: the property book is numbered, and a
  // cadet holding a labeled item is looking for its number.
  const items = await prisma.inventoryItem.findMany({ orderBy: { serial: "asc" } });

  const initial: InventoryItemRow[] = items.map((i) => ({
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

  return <InventoryClient initial={initial} canEdit={editable} />;
}
