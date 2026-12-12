ALTER TABLE "StaffEvaluation"
  ADD COLUMN "rosterEntryId" TEXT,
  ADD COLUMN "flightEvaluationCadetId" TEXT,
  ADD COLUMN "sentToPersonnelAt" TIMESTAMP(3),
  ALTER COLUMN "evaluatorId" DROP NOT NULL,
  DROP CONSTRAINT "StaffEvaluation_evaluatorId_fkey";

CREATE INDEX "StaffEvaluation_rosterEntryId_idx" ON "StaffEvaluation"("rosterEntryId");
CREATE UNIQUE INDEX "StaffEvaluation_flightEvaluationCadetId_key" ON "StaffEvaluation"("flightEvaluationCadetId");

ALTER TABLE "StaffEvaluation"
  ADD CONSTRAINT "StaffEvaluation_evaluatorId_fkey" FOREIGN KEY ("evaluatorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "StaffEvaluation_rosterEntryId_fkey" FOREIGN KEY ("rosterEntryId") REFERENCES "RosterEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "StaffEvaluation_flightEvaluationCadetId_fkey" FOREIGN KEY ("flightEvaluationCadetId") REFERENCES "FlightEvaluationCadet"("id") ON DELETE SET NULL ON UPDATE CASCADE;
