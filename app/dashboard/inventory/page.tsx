export const dynamic = "force-dynamic";

import { requirePagePermission } from "@/lib/permissions-server";
import { canEdit } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import InventoryClient from "./InventoryClient";
import { inventoryWithCheckouts } from "@/lib/inventory-stock";
import { listCheckoutCadets, toInventoryRow } from "./inventory-row";

export const metadata = { title: "Logistics" };

export default async function InventoryPage() {
  const session = await requirePagePermission("inventory", "view");
  const editable = canEdit(session.user.roles, "inventory");

  // Serial order, not name order: the property book is numbered, and a
  // cadet holding a labeled item is looking for its number.
  const [[items], roster] = await Promise.all([
    prisma.$transaction([
      prisma.inventoryItem.findMany({ orderBy: { serial: "asc" }, include: inventoryWithCheckouts })
    ], { isolationLevel: "RepeatableRead" }),
    editable ? listCheckoutCadets() : []
  ]);
  return <InventoryClient initial={items.map(toInventoryRow)} canEdit={editable} roster={roster} />;
}
