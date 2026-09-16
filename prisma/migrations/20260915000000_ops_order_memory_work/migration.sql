-- Lets the Operations Order carry several pieces of memory work (Honor
-- Code, Core Values, whatever else the unit drills) instead of exactly
-- one, with a selector on the page to switch between them.
--
-- One additive, nullable column. The existing honorCode/honorCodeTitle/
-- honorCodeLead columns are untouched and still populated, so rolling
-- back to the previous deploy loses nothing: the app falls back to them
-- whenever this column is null.
--
-- Safe to run against the live unit database.

-- AlterTable
ALTER TABLE "OpsOrderStatus" ADD COLUMN IF NOT EXISTS "memoryWork" JSONB;
