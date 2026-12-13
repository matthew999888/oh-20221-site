import { inventoryStock, type StockItem } from "@/lib/inventory-stock";
import type { CheckoutCadet } from "@/lib/inventory-recipient";
import { prisma } from "@/lib/prisma";
import type { InventoryItemRow } from "./types";

export async function listCheckoutCadets(): Promise<CheckoutCadet[]> {
  const roster = await prisma.rosterEntry.findMany({
    where: { active: true },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    select: { id: true, firstName: true, lastName: true, flight: true, grade: true }
  });
  return roster.map(({ id, firstName, lastName, flight, grade }) => ({
    id, name: `${firstName} ${lastName}`, flight, grade
  }));
}

export function toInventoryRow(item: StockItem): InventoryItemRow {
  const { checkedOutQuantity, availableQuantity, checkouts } = inventoryStock(item);
  return {
    id: item.id,
    serial: item.serial,
    serialAssigned: item.serialAssigned,
    name: item.name,
    category: item.category,
    sku: item.sku,
    quantity: item.quantity,
    checkedOutQuantity,
    availableQuantity,
    needsAttentionQuantity: item.needsAttentionQuantity,
    lowStockThreshold: item.lowStockThreshold,
    size: item.size,
    checkouts: checkouts.map(({ id, holder, rosterEntryId, quantity, checkedOutAt }) => ({
      id, holder, rosterEntryId, quantity, checkedOutAt: checkedOutAt?.toISOString() ?? null
    })),
    condition: item.condition,
    status: item.status,
    statusChangedAt: item.statusChangedAt?.toISOString() ?? null,
    location: item.location,
    assignedTo: item.assignedTo,
    notes: item.notes
  };
}
