-- Contact email per cadet on the roster.
--
-- Separate from User.email: that is a portal login credential and only
-- exists for cadets who registered an account. This is the address staff
-- reach the cadet on, and most of the roster has no account.
--
-- Nullable and additive; no existing row changes. This column is never
-- rendered on the public roster.

-- AlterTable
ALTER TABLE "RosterEntry" ADD COLUMN IF NOT EXISTS "email" TEXT;
