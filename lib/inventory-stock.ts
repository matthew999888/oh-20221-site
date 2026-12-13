import type { InventoryCheckout, InventoryItem, Prisma } from "@prisma/client";
import type { CheckoutRecipient } from "./inventory-recipient";

export const inventoryWithCheckouts = {
  checkouts: { orderBy: { checkedOutAt: "asc" } }
} satisfies Prisma.InventoryItemInclude;

export type StockItem = InventoryItem & { checkouts: InventoryCheckout[] };

type OpenCheckout = Pick<InventoryCheckout, "holder" | "quantity" | "rosterEntryId"> & {
  id: string | null;
  checkedOutAt: Date | null;
};

export function inventoryStock(item: Pick<StockItem, "quantity" | "status" | "assignedTo" | "statusChangedAt" | "checkouts" | "needsAttentionQuantity">) {
  let checkouts: OpenCheckout[] = item.checkouts;
  if (!checkouts.length && item.status === "checked_out") {
    // Older records marked the entire tagged row out, even for shared stock.
    checkouts = [{
      id: null,
      holder: item.assignedTo,
      rosterEntryId: null,
      quantity: Math.max(1, item.quantity),
      checkedOutAt: item.statusChangedAt
    }];
  }
  const checkedOutQuantity = checkouts.reduce((sum, checkout) => sum + checkout.quantity, 0);
  return {
    checkouts,
    checkedOutQuantity,
    availableQuantity: Math.max(0, item.quantity - checkedOutQuantity - item.needsAttentionQuantity)
  };
}

export class InventoryStockError extends Error {}

export async function lockInventoryItem(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "InventoryItem" WHERE id = ${id} FOR UPDATE`;
  const item = await tx.inventoryItem.findUnique({ where: { id }, include: inventoryWithCheckouts });
  if (!item) throw new InventoryStockError("That item no longer exists.");
  return item;
}

export type StockMovement =
  | ({ kind: "checked_out"; quantity: number } & CheckoutRecipient)
  | { kind: "checked_in"; checkoutId?: string | null; quantity: number; needsAttention?: boolean };

// The caller holds the item lock for the whole operation, including the
// availability check, so concurrent requests cannot issue the same stock.
export async function recordInventoryMovement(tx: Prisma.TransactionClient, item: StockItem, movement: StockMovement) {
  const { quantity } = movement;
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    throw new InventoryStockError("Enter a whole number of copies.");
  }

  const stock = inventoryStock(item);
  let holder: string | null;
  let rosterEntryId: string | null;
  if (movement.kind === "checked_out") {
    if (quantity > stock.availableQuantity) {
      throw new InventoryStockError(`Only ${stock.availableQuantity} available to check out.`);
    }
    const cadet = "rosterEntryId" in movement
      ? await tx.rosterEntry.findFirst({
        where: { id: movement.rosterEntryId, active: true },
        select: { id: true, firstName: true, lastName: true }
      })
      : null;
    if ("rosterEntryId" in movement && !cadet) {
      throw new InventoryStockError("That cadet is no longer active on the roster. Choose another recipient.");
    }
    holder = cadet ? `${cadet.firstName} ${cadet.lastName}` : "holder" in movement ? movement.holder.trim() : null;
    rosterEntryId = cadet?.id ?? null;
    if (!holder) throw new InventoryStockError("Enter who is checking out the item.");
    await tx.inventoryCheckout.create({ data: { inventoryItemId: item.id, holder, rosterEntryId, quantity } });
  } else {
    const checkout = stock.checkouts.find((entry) => entry.id === movement.checkoutId)
      ?? (movement.checkoutId === undefined && stock.checkouts.length === 1 ? stock.checkouts[0] : undefined);
    if (!checkout || quantity > checkout.quantity) {
      throw new InventoryStockError("That many copies are no longer checked out on this loan. Refresh and try again.");
    }
    holder = checkout.holder;
    rosterEntryId = checkout.rosterEntryId;
    const remaining = checkout.quantity - quantity;
    if (checkout.id && remaining === 0) {
      await tx.inventoryCheckout.delete({ where: { id: checkout.id } });
    } else if (checkout.id) {
      await tx.inventoryCheckout.update({ where: { id: checkout.id }, data: { quantity: remaining } });
    } else if (remaining > 0) {
      await tx.inventoryCheckout.create({
        data: { inventoryItemId: item.id, holder, quantity: remaining, checkedOutAt: checkout.checkedOutAt ?? undefined }
      });
    }
  }

  const open = await tx.inventoryCheckout.findMany({ where: { inventoryItemId: item.id }, select: { holder: true } });
  const holders = new Set(open.map((checkout) => checkout.holder));
  const updated = await tx.inventoryItem.update({
    where: { id: item.id },
    data: {
      status: open.length ? "checked_out" : "checked_in",
      statusChangedAt: new Date(),
      assignedTo: holders.size === 1 ? open[0].holder : null,
      ...(movement.kind === "checked_in" && movement.needsAttention
        ? { needsAttentionQuantity: { increment: quantity } }
        : {})
    },
    include: inventoryWithCheckouts
  });
  return { item: updated, holder, rosterEntryId };
}
