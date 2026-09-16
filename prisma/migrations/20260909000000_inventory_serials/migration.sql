-- Gives every inventory item a unique serial number (asset tag) — the
-- number printed on its QR label and the key the in-app scanner looks
-- up.
--
-- Additive and idempotent: no existing column is dropped and no row
-- loses data. Rows that predate this migration are backfilled from the
-- same sequence new rows draw from, so the numbering has no gaps and no
-- collisions with numbers handed out later.
--
-- Safe to run against the live unit database.

-- The source of auto-assigned numbers. A sequence (rather than
-- MAX(serial) + 1) because two cadets adding stock at the same time
-- would otherwise race for the same number; nextval() is atomic and
-- never hands the same value to two transactions.
CREATE SEQUENCE IF NOT EXISTS "inventory_serial_seq" START 1;

-- The app connects as app_user, which does not own this sequence. A
-- default ACL on the public schema already grants app_user USAGE on
-- sequences postgres creates, so this is usually redundant — but if that
-- default is ever changed, the failure mode is every "Add item" throwing
-- "permission denied for sequence" with the cause three layers away.
-- Cheap to state outright. Guarded so this migration still runs on a
-- database that has no app_user (a local dev copy, a fresh restore).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    EXECUTE 'GRANT USAGE, SELECT ON SEQUENCE "inventory_serial_seq" TO app_user';
  END IF;
END $$;

-- AlterTable
ALTER TABLE "InventoryItem" ADD COLUMN IF NOT EXISTS "serial" TEXT;
ALTER TABLE "InventoryItem" ADD COLUMN IF NOT EXISTS "serialAssigned" BOOLEAN NOT NULL DEFAULT false;

-- Backfill existing rows, oldest first, so the numbers run in the order
-- the items were actually added to the unit.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN SELECT "id" FROM "InventoryItem" WHERE "serial" IS NULL ORDER BY "createdAt" ASC, "id" ASC
  LOOP
    UPDATE "InventoryItem"
    SET "serial" = 'OH20221-' || LPAD(nextval('inventory_serial_seq')::text, 6, '0')
    WHERE "id" = r."id";
  END LOOP;
END $$;

ALTER TABLE "InventoryItem" ALTER COLUMN "serial" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "InventoryItem_serial_key" ON "InventoryItem"("serial");
