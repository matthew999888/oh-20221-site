CREATE TABLE "InventoryCheckout" (
    "id" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "holder" TEXT,
    "quantity" INTEGER NOT NULL,
    "checkedOutAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryCheckout_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "InventoryCheckout_quantity_check" CHECK ("quantity" > 0),
    CONSTRAINT "InventoryCheckout_inventoryItemId_fkey"
      FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "InventoryCheckout_inventoryItemId_idx" ON "InventoryCheckout"("inventoryItemId");
