-- Adds the cadet purchase request: what a cadet wants Finance to buy,
-- how many, roughly what it costs, and what it is for.
--
-- Purely additive — one new table, no existing table touched. Safe to
-- run against the live unit database.

-- CreateTable
CREATE TABLE IF NOT EXISTS "FinanceRequest" (
    "id" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "cadetName" TEXT NOT NULL,
    "department" TEXT,
    "item" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    -- Money is stored as integer cents, never a float: 7 x 19.99 in
    -- floating point is 139.92999999999998, and a purchase request is
    -- the last place that should show up.
    "costPerItemCents" INTEGER,
    "intendedUse" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "FinanceRequest_requesterId_idx" ON "FinanceRequest"("requesterId");
CREATE INDEX IF NOT EXISTS "FinanceRequest_createdAt_idx" ON "FinanceRequest"("createdAt");

-- AddForeignKey
-- Cascade: if a cadet's account is deleted their requests go with it.
-- They are personal asks, not unit records of decisions taken.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FinanceRequest_requesterId_fkey') THEN
    ALTER TABLE "FinanceRequest"
      ADD CONSTRAINT "FinanceRequest_requesterId_fkey"
      FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- The app connects as app_user, which does not own this table. New
-- tables inherit grants from the public-schema default ACL, but stating
-- it outright means a changed default surfaces here rather than as a
-- "permission denied for table FinanceRequest" the first time a cadet
-- submits. Guarded so this still runs where app_user does not exist.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "FinanceRequest" TO app_user';
  END IF;
END $$;
