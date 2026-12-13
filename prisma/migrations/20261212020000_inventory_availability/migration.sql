ALTER TABLE "InventoryItem"
  ADD COLUMN "needsAttentionQuantity" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lowStockThreshold" INTEGER,
  ADD CONSTRAINT "InventoryItem_needsAttentionQuantity_check" CHECK ("needsAttentionQuantity" >= 0),
  ADD CONSTRAINT "InventoryItem_lowStockThreshold_check" CHECK ("lowStockThreshold" >= 0);
