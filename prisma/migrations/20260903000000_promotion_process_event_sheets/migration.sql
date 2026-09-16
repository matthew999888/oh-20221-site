-- Adds the four-step promotion process (flight evaluation -> testing ->
-- department grading -> superintendent signature), the cadet ranking
-- history it produces, staff comments shown on the cadet profile, and
-- the online event sheet.
--
-- All additive: no existing table loses a column and no existing row is
-- rewritten, so this is safe to run against the live unit database.

-- CreateEnum
CREATE TYPE "PromotionStage" AS ENUM ('flight_evaluation', 'testing', 'grading', 'superintendent_review', 'approved', 'denied');

-- CreateTable
CREATE TABLE "FlightEvaluation" (
    "id" TEXT NOT NULL,
    "flight" TEXT NOT NULL,
    "evaluatedOn" TIMESTAMP(3) NOT NULL,
    "submittedById" TEXT,
    "instructorNote" TEXT,
    "sentToPersonnelAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FlightEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FlightEvaluationCadet" (
    "id" TEXT NOT NULL,
    "flightEvaluationId" TEXT NOT NULL,
    "rosterEntryId" TEXT NOT NULL,
    "readyForPromotion" BOOLEAN NOT NULL DEFAULT false,
    "reasons" JSONB NOT NULL DEFAULT '[]',
    "note" TEXT,

    CONSTRAINT "FlightEvaluationCadet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PromotionCase" (
    "id" TEXT NOT NULL,
    "rosterEntryId" TEXT NOT NULL,
    "fromRank" INTEGER,
    "targetRank" INTEGER NOT NULL,
    "attemptNumber" INTEGER NOT NULL DEFAULT 1,
    "stage" "PromotionStage" NOT NULL DEFAULT 'flight_evaluation',
    "flightEvaluationCadetId" TEXT,
    "testOrderedAt" TIMESTAMP(3),
    "testOrderedById" TEXT,
    "testTakenOn" TIMESTAMP(3),
    "score" INTEGER,
    "totalPoints" INTEGER,
    "gradingDept" TEXT,
    "gradedById" TEXT,
    "gradedAt" TIMESTAMP(3),
    "onlineAttemptId" TEXT,
    "submittedToSuptAt" TIMESTAMP(3),
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "signatureName" TEXT,
    "decisionNote" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PromotionCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CadetComment" (
    "id" TEXT NOT NULL,
    "rosterEntryId" TEXT NOT NULL,
    "authorId" TEXT,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CadetComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventSheet" (
    "id" TEXT NOT NULL,
    "eventId" TEXT,
    "title" TEXT NOT NULL,
    "eventDate" TIMESTAMP(3) NOT NULL,
    "startTime" TEXT,
    "endTime" TEXT,
    "location" TEXT,
    "uniform" TEXT,
    "oic" TEXT,
    "ncoic" TEXT,
    "purpose" TEXT,
    "personnelRequired" TEXT,
    "equipment" TEXT,
    "transportation" TEXT,
    "timeline" JSONB NOT NULL DEFAULT '[]',
    "safety" TEXT,
    "budget" TEXT,
    "pocName" TEXT,
    "pocPhone" TEXT,
    "pocEmail" TEXT,
    "preparedById" TEXT,
    "preparedOn" TIMESTAMP(3),
    "approvedBy" TEXT,
    "approvedOn" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventSheet_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FlightEvaluation_flight_evaluatedOn_idx" ON "FlightEvaluation"("flight", "evaluatedOn");
CREATE INDEX "FlightEvaluation_sentToPersonnelAt_idx" ON "FlightEvaluation"("sentToPersonnelAt");
CREATE INDEX "FlightEvaluationCadet_rosterEntryId_idx" ON "FlightEvaluationCadet"("rosterEntryId");
CREATE UNIQUE INDEX "FlightEvaluationCadet_flightEvaluationId_rosterEntryId_key" ON "FlightEvaluationCadet"("flightEvaluationId", "rosterEntryId");
CREATE UNIQUE INDEX "PromotionCase_flightEvaluationCadetId_key" ON "PromotionCase"("flightEvaluationCadetId");
CREATE UNIQUE INDEX "PromotionCase_onlineAttemptId_key" ON "PromotionCase"("onlineAttemptId");
CREATE INDEX "PromotionCase_rosterEntryId_targetRank_idx" ON "PromotionCase"("rosterEntryId", "targetRank");
CREATE INDEX "PromotionCase_stage_idx" ON "PromotionCase"("stage");
CREATE INDEX "PromotionCase_updatedAt_idx" ON "PromotionCase"("updatedAt");
CREATE INDEX "CadetComment_rosterEntryId_createdAt_idx" ON "CadetComment"("rosterEntryId", "createdAt");
CREATE UNIQUE INDEX "EventSheet_eventId_key" ON "EventSheet"("eventId");
CREATE INDEX "EventSheet_eventDate_idx" ON "EventSheet"("eventDate");

-- AddForeignKey
ALTER TABLE "FlightEvaluation" ADD CONSTRAINT "FlightEvaluation_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FlightEvaluationCadet" ADD CONSTRAINT "FlightEvaluationCadet_flightEvaluationId_fkey" FOREIGN KEY ("flightEvaluationId") REFERENCES "FlightEvaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FlightEvaluationCadet" ADD CONSTRAINT "FlightEvaluationCadet_rosterEntryId_fkey" FOREIGN KEY ("rosterEntryId") REFERENCES "RosterEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PromotionCase" ADD CONSTRAINT "PromotionCase_rosterEntryId_fkey" FOREIGN KEY ("rosterEntryId") REFERENCES "RosterEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PromotionCase" ADD CONSTRAINT "PromotionCase_flightEvaluationCadetId_fkey" FOREIGN KEY ("flightEvaluationCadetId") REFERENCES "FlightEvaluationCadet"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PromotionCase" ADD CONSTRAINT "PromotionCase_onlineAttemptId_fkey" FOREIGN KEY ("onlineAttemptId") REFERENCES "PromotionTestAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CadetComment" ADD CONSTRAINT "CadetComment_rosterEntryId_fkey" FOREIGN KEY ("rosterEntryId") REFERENCES "RosterEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CadetComment" ADD CONSTRAINT "CadetComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EventSheet" ADD CONSTRAINT "EventSheet_preparedById_fkey" FOREIGN KEY ("preparedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EventSheet" ADD CONSTRAINT "EventSheet_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;
