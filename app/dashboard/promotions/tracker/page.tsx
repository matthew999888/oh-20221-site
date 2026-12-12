export const dynamic = "force-dynamic";

import { requirePagePermission } from "@/lib/permissions-server";
import { canEdit } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { parseReasonIds } from "@/lib/promotion-reasons";
import ProcessNav from "../_components/ProcessNav";
import TrackerClient, {
  type CaseRecord,
  type PendingEvaluation,
  type RosterCadet,
  type OnlineAttemptOption,
  type UnmatchedAttempt
} from "./TrackerClient";

/**
 * Steps 2-4 of the promotion process in one board, plus the cadet
 * ranking history the Personnel Officer maintains.
 */
export default async function PromotionTrackerPage() {
  const session = await requirePagePermission("promotion-tracker", "view");
  const editable = canEdit(session.user.roles, "promotion-tracker");
  const isSuperintendent = session.user.roles.includes("superintendent") || session.user.roles.includes("admin");

  const [cases, roster, pendingEvals, attempts, unmatchedEvaluations] = await Promise.all([
    prisma.promotionCase.findMany({
      orderBy: [{ updatedAt: "desc" }],
      include: {
        rosterEntry: true,
        flightEvaluationCadet: { include: { flightEvaluation: true, staffEvaluation: { select: { id: true, deletedAt: true } } } }
      }
    }),
    prisma.rosterEntry.findMany({
      where: { active: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }]
    }),
    // Keep sent staff forms available to Personnel even when the cadet
    // was not marked ready. Legacy flight lists only feed ready cadets.
    prisma.flightEvaluationCadet.findMany({
      where: {
        flightEvaluation: { sentToPersonnelAt: { not: null } },
        OR: [
          { readyForPromotion: true, staffEvaluation: null },
          { staffEvaluation: { is: { deletedAt: null } } }
        ]
      },
      include: { rosterEntry: true, flightEvaluation: true, staffEvaluation: { select: { id: true, readiness: true } } },
      orderBy: { flightEvaluation: { evaluatedOn: "desc" } }
    }),
    prisma.promotionTestAttempt.findMany({
      orderBy: { submittedAt: "desc" },
      take: 200,
      include: {
        user: { select: { name: true, rosterEntry: { select: { id: true } } } },
        _count: { select: { responses: { where: { awardedPoints: null } } } }
      }
    }),
    prisma.staffEvaluation.findMany({
      where: { deletedAt: null, sentToPersonnelAt: { not: null }, flightEvaluationCadetId: null },
      orderBy: { evalDate: "desc" },
      select: { id: true, cadetName: true, cadetFlight: true, evalDate: true }
    })
  ]);

  // Portal tests that reached nobody: submitted by a cadet who had no
  // open case at the time, so linkAttemptToOpenCase had nothing to
  // attach to. Personnel opens a case straight from one of these.
  const unmatched = attempts.filter((a) => a.user.rosterEntry?.id && !cases.some((c) => c.onlineAttemptId === a.id));

  // Tests sat by accounts that no roster entry claims. Nothing can be
  // done with these from here — the fix is on the cadet's profile — but
  // leaving them uncounted is how they stayed invisible for so long.
  const orphanAttemptCount = attempts.filter((a) => !a.user.rosterEntry?.id).length;

  const caseRecords: CaseRecord[] = cases.map((c) => ({
    id: c.id,
    rosterEntryId: c.rosterEntryId,
    cadetName: `${c.rosterEntry.lastName}, ${c.rosterEntry.firstName}`,
    cadetFlight: c.rosterEntry.flight,
    cadetRank: c.rosterEntry.rank,
    fromRank: c.fromRank,
    targetRank: c.targetRank,
    attemptNumber: c.attemptNumber,
    stage: c.stage,
    testOrderedAt: c.testOrderedAt?.toISOString() ?? null,
    testTakenOn: c.testTakenOn ? c.testTakenOn.toISOString().slice(0, 10) : null,
    score: c.score,
    totalPoints: c.totalPoints,
    gradingDept: c.gradingDept,
    gradedAt: c.gradedAt?.toISOString() ?? null,
    onlineAttemptId: c.onlineAttemptId,
    submittedToSuptAt: c.submittedToSuptAt?.toISOString() ?? null,
    decidedAt: c.decidedAt?.toISOString() ?? null,
    signatureName: c.signatureName,
    decisionNote: c.decisionNote,
    notes: c.notes ?? "",
    flightEvalFlight: c.flightEvaluationCadet?.flightEvaluation.flight ?? null,
    flightEvalReasons: parseReasonIds(c.flightEvaluationCadet?.reasons),
    flightEvalNote: c.flightEvaluationCadet?.note ?? null,
    staffEvaluationId: c.flightEvaluationCadet?.staffEvaluation?.deletedAt
      ? undefined
      : c.flightEvaluationCadet?.staffEvaluation?.id
  }));

  const rosterOptions: RosterCadet[] = roster.map((r) => ({
    id: r.id,
    name: `${r.lastName}, ${r.firstName}`,
    flight: r.flight,
    rank: r.rank
  }));

  const pending: PendingEvaluation[] = pendingEvals.map((fc) => ({
    flightEvaluationCadetId: fc.id,
    rosterEntryId: fc.rosterEntryId,
    cadetName: `${fc.rosterEntry.lastName}, ${fc.rosterEntry.firstName}`,
    cadetRank: fc.rosterEntry.rank,
    flight: fc.flightEvaluation.flight,
    evaluatedOn: fc.flightEvaluation.evaluatedOn.toISOString().slice(0, 10),
    ready: fc.readyForPromotion,
    readiness: fc.staffEvaluation?.readiness ?? null,
    reasons: parseReasonIds(fc.reasons),
    note: fc.note ?? "",
    staffEvaluationId: fc.staffEvaluation?.id
  }));

  const onlineAttempts: OnlineAttemptOption[] = attempts
    .filter((a) => a.user.rosterEntry?.id)
    .map((a) => ({
      id: a.id,
      rosterEntryId: a.user.rosterEntry!.id,
      cadetName: a.user.name,
      rank: a.rank,
      score: a.score,
      total: a.totalQuestions,
      ungradedWritten: a._count.responses,
      submittedAt: a.submittedAt.toISOString().slice(0, 10)
    }));

  const unmatchedAttempts: UnmatchedAttempt[] = unmatched.map((a) => ({
    id: a.id,
    rosterEntryId: a.user.rosterEntry!.id,
    cadetName: a.user.name,
    rank: a.rank,
    score: a.score,
    total: a.totalQuestions,
    ungradedWritten: a._count.responses,
    submittedAt: a.submittedAt.toISOString().slice(0, 10)
  }));

  return (
    <div className="dash-page">
      <h1 className="dash-page__title">Promotion Tracker</h1>
      <ProcessNav current="tracker" />
      <p className="dash-page__subtitle">
        Open promotion cases from evaluations sent to Personnel. Track testing, grading, final decisions, and rank history.
      </p>

      <TrackerClient
        initialCases={caseRecords}
        roster={rosterOptions}
        pendingEvaluations={pending}
        unmatchedEvaluations={unmatchedEvaluations.map((evaluation) => ({
          ...evaluation, evalDate: evaluation.evalDate.toISOString().slice(0, 10)
        }))}
        onlineAttempts={onlineAttempts}
        unmatchedAttempts={unmatchedAttempts}
        orphanAttemptCount={orphanAttemptCount}
        editable={editable}
        isSuperintendent={isSuperintendent}
      />
    </div>
  );
}
