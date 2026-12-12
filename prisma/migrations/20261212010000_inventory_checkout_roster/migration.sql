ALTER TABLE "InventoryCheckout"
  ADD COLUMN "rosterEntryId" TEXT,
  ADD CONSTRAINT "InventoryCheckout_rosterEntryId_fkey"
    FOREIGN KEY ("rosterEntryId") REFERENCES "RosterEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "InventoryCheckout_rosterEntryId_idx" ON "InventoryCheckout"("rosterEntryId");
