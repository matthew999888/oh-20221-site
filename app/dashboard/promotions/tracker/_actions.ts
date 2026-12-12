"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertPagePermission, PermissionError } from "@/lib/permissions-server";
import { logActivity } from "@/lib/activity-log";
import { isTestableRank } from "@/lib/promotion-ranks";
import { linkAttemptToOpenCase } from "@/lib/promotion-link";

/**
 * Steps 2-4 of the promotion process, plus the paper-score entry that
 * feeds the cadet ranking history.
 *
 * Each action is one handoff in the chain of custody rather than a
 * general "update this case", so the activity log reads as the process
 * actually ran — who ordered the test, which department graded it, who
 * signed it — instead of a pile of indistinguishable edits.
 */

function revalidateAll() {
  revalidatePath("/dashboard/promotions/tracker");
  revalidatePath("/dashboard/promotion-scores");
  revalidatePath("/dashboard/cadets");
}

/**
 * The Superintendent's signature is the one step that is about WHO signs
 * it, not merely about having tracker access. Personnel and Training
 * both hold tracker edit so they can move cases along; neither may sign
 * off on a promotion.
 */
async function assertSuperintendent() {
  const session = await assertPagePermission("promotion-tracker", "edit");
  const roles = session.user.roles;
  if (!roles.includes("superintendent") && !roles.includes("admin")) {
    throw new PermissionError("Only the Superintendent can validate a promotion.");
  }
  return session;
}

export type OpenCaseInput = {
  rosterEntryId: string;
  targetRank: number;
  fromRank: number | null;
  flightEvaluationCadetId?: string | null;
  notes?: string;
};

/**
 * Opens a case. attemptNumber is derived from how many cases already
 * exist for this cadet at this rank, so "how many attempts has it taken"
 * is answered by the data rather than by a counter someone has to
 * remember to bump.
 */
export async function openPromotionCase(input: OpenCaseInput) {
  const session = await assertPagePermission("promotion-tracker", "edit");

  if (!isTestableRank(input.targetRank)) throw new Error("That is not a valid rank to test for.");
  const created = await prisma.$transaction(async (tx) => {
    if (input.flightEvaluationCadetId) {
      // Coordinate with Personnel deletion so a stale tracker cannot open a deleted evaluation.
      await tx.$queryRaw`SELECT id FROM "StaffEvaluation"
        WHERE "flightEvaluationCadetId" = ${input.flightEvaluationCadetId} FOR UPDATE`;
      const evaluation = await tx.flightEvaluationCadet.findFirst({
        where: {
          id: input.flightEvaluationCadetId,
          rosterEntryId: input.rosterEntryId,
          readyForPromotion: true,
          flightEvaluation: { sentToPersonnelAt: { not: null } },
          OR: [{ staffEvaluation: null }, { staffEvaluation: { is: { deletedAt: null } } }]
        },
        select: { id: true }
      });
      if (!evaluation) throw new Error("This cadet does not have a sent evaluation marked ready for promotion.");
    }

    const [priorAttempts, alreadyLinked] = await Promise.all([
      tx.promotionCase.count({
        where: { rosterEntryId: input.rosterEntryId, targetRank: input.targetRank }
      }),
      // flightEvaluationCadetId is unique, so a second attempt built on the
      // SAME evaluation row cannot reuse the link. That happens for real:
      // a denied case sends the cadet back into the queue on the strength
      // of the same form. The second case is opened unlinked rather than
      // crashing on the constraint — the evaluation is still reachable
      // from the first attempt and from the cadet profile.
      input.flightEvaluationCadetId
        ? tx.promotionCase.findUnique({
            where: { flightEvaluationCadetId: input.flightEvaluationCadetId },
            select: { id: true }
          })
        : Promise.resolve(null)
    ]);

    return tx.promotionCase.create({
      data: {
        rosterEntryId: input.rosterEntryId,
        targetRank: input.targetRank,
        fromRank: input.fromRank,
        attemptNumber: priorAttempts + 1,
        flightEvaluationCadetId: alreadyLinked ? null : input.flightEvaluationCadetId || null,
        notes: input.notes?.trim() || null,
        stage: "flight_evaluation"
      }
    });
  });

  await logActivity(session.user.id, "promotion-case.opened", "PromotionCase", created.id, {
    targetRank: input.targetRank,
    attemptNumber: created.attemptNumber
  });
  revalidateAll();
  return created.id;
}

/** Step 2: Personnel tells the flight commander to give the test. */
export async function orderTest(caseId: string) {
  const session = await assertPagePermission("promotion-tracker", "edit");

  await prisma.promotionCase.update({
    where: { id: caseId },
    data: { stage: "testing", testOrderedAt: new Date(), testOrderedById: session.user.id }
  });

  await logActivity(session.user.id, "promotion-case.test-ordered", "PromotionCase", caseId);
  revalidateAll();
}

/** Step 3a: the completed test goes out to the grading department. */
export async function sendForGrading(caseId: string, gradingDept: string) {
  const session = await assertPagePermission("promotion-tracker", "edit");

  await prisma.promotionCase.update({
    where: { id: caseId },
    data: { stage: "grading", gradingDept: gradingDept || null }
  });

  await logActivity(session.user.id, "promotion-case.sent-for-grading", "PromotionCase", caseId, { gradingDept });
  revalidateAll();
}

export type ScoreInput = {
  testTakenOn: string; // yyyy-mm-dd
  score: number;
  totalPoints: number;
  gradingDept: string;
};

/**
 * Step 3b: the department reports the score and Personnel files it.
 *
 * This is the paper-test entry point — an online attempt already has a
 * PromotionTestAttempt row and gets linked instead (see
 * linkOnlineAttempt). Scores are validated here rather than trusted from
 * the form: a score above the total, or a zero total, would silently
 * poison every average the cadet profile computes.
 */
export async function recordScore(caseId: string, input: ScoreInput) {
  const session = await assertPagePermission("promotion-tracker", "edit");

  const total = Math.trunc(input.totalPoints);
  const score = Math.trunc(input.score);
  if (!Number.isFinite(total) || total <= 0) throw new Error("Total points must be a positive number.");
  if (!Number.isFinite(score) || score < 0) throw new Error("Score cannot be negative.");
  if (score > total) throw new Error("Score cannot be higher than the total points possible.");

  await prisma.promotionCase.update({
    where: { id: caseId },
    data: {
      stage: "grading",
      testTakenOn: input.testTakenOn ? new Date(input.testTakenOn) : new Date(),
      score,
      totalPoints: total,
      gradingDept: input.gradingDept || null,
      gradedById: session.user.id,
      gradedAt: new Date()
    }
  });

  await logActivity(session.user.id, "promotion-case.scored", "PromotionCase", caseId, {
    score,
    total,
    gradingDept: input.gradingDept
  });
  revalidateAll();
}

/**
 * Attaches an already-submitted online attempt to a case, so a cadet who
 * tested in the portal does not get their score retyped by hand. The
 * unique constraint on onlineAttemptId stops one attempt being used to
 * satisfy two cases.
 */
export async function linkOnlineAttempt(caseId: string, attemptId: string) {
  const session = await assertPagePermission("promotion-tracker", "edit");

  const attempt = await prisma.promotionTestAttempt.findUnique({
    where: { id: attemptId },
    include: { responses: { select: { awardedPoints: true } } }
  });
  if (!attempt) throw new Error("That test attempt no longer exists.");

  // Same rule the automatic link uses: only a fully machine-graded
  // attempt carries a final score. Writing the partial number for a test
  // with unmarked written answers would read as final and under-report
  // the cadet — and the tracker would then let it go to the
  // Superintendent on a score nobody finished.
  const ungradedWritten = attempt.responses.filter((r) => r.awardedPoints === null).length;
  const autoScored = ungradedWritten === 0;

  await prisma.promotionCase.update({
    where: { id: caseId },
    data: {
      stage: "grading",
      onlineAttemptId: attemptId,
      testTakenOn: attempt.submittedAt,
      ...(autoScored
        ? {
            score: attempt.score,
            totalPoints: attempt.totalQuestions,
            gradedById: session.user.id,
            gradedAt: new Date()
          }
        : {})
    }
  });

  await logActivity(session.user.id, "promotion-case.linked-online-attempt", "PromotionCase", caseId, {
    attemptId,
    autoScored,
    ungradedWritten
  });
  revalidateAll();
}

/**
 * Opens a case around an online attempt that arrived with nowhere to go.
 *
 * A cadet can sit a portal test before Personnel has opened anything —
 * keen cadets do exactly that. Rather than making Personnel open a case
 * and then hunt for the attempt to link, this does both: the case is
 * created at the testing stage and linkAttemptToOpenCase immediately
 * claims it, so the case lands in grading with the score already on it.
 */
export async function openCaseFromAttempt(attemptId: string) {
  const session = await assertPagePermission("promotion-tracker", "edit");

  const attempt = await prisma.promotionTestAttempt.findUnique({
    where: { id: attemptId },
    include: { user: { select: { rosterEntry: { select: { id: true } } } }, promotionCase: { select: { id: true } } }
  });

  if (!attempt) throw new Error("That test attempt no longer exists.");
  if (attempt.promotionCase) throw new Error("That attempt is already attached to a case.");
  // Historical C/AB attempts predate the entry rank being untestable.
  if (!isTestableRank(attempt.rank)) {
    throw new Error("Airman Basic is awarded for joining the program, so there is no case to open for it.");
  }

  const rosterEntryId = attempt.user.rosterEntry?.id;
  if (!rosterEntryId) {
    throw new Error("That cadet has no roster entry, so there is nobody to open a case for.");
  }

  const priorAttempts = await prisma.promotionCase.count({
    where: { rosterEntryId, targetRank: attempt.rank }
  });

  const created = await prisma.promotionCase.create({
    data: {
      rosterEntryId,
      targetRank: attempt.rank,
      fromRank: null,
      attemptNumber: priorAttempts + 1,
      stage: "testing",
      testOrderedAt: new Date(),
      testOrderedById: session.user.id
    }
  });

  const linked = await linkAttemptToOpenCase(attempt.id);

  await logActivity(session.user.id, "promotion-case.opened-from-attempt", "PromotionCase", created.id, {
    attemptId,
    targetRank: attempt.rank,
    autoScored: linked?.autoScored ?? false
  });
  revalidateAll();
  return created.id;
}

/** Step 4a: Personnel forwards the packet to the Superintendent. */
export async function sendToSuperintendent(caseId: string) {
  const session = await assertPagePermission("promotion-tracker", "edit");

  await prisma.promotionCase.update({
    where: { id: caseId },
    data: { stage: "superintendent_review", submittedToSuptAt: new Date() }
  });

  await logActivity(session.user.id, "promotion-case.sent-to-superintendent", "PromotionCase", caseId);
  revalidateAll();
}

/** Step 4b: the Superintendent validates or denies the promotion. */
export async function decideCase(
  caseId: string,
  decision: "approved" | "denied",
  signatureName: string,
  note: string
) {
  const session = await assertSuperintendent();

  if (!signatureName.trim()) {
    throw new Error("Type your name to sign this decision.");
  }

  await prisma.promotionCase.update({
    where: { id: caseId },
    data: {
      stage: decision,
      decidedById: session.user.id,
      decidedAt: new Date(),
      signatureName: signatureName.trim(),
      decisionNote: note.trim() || null
    }
  });

  await logActivity(session.user.id, `promotion-case.${decision}`, "PromotionCase", caseId);
  revalidateAll();
}

/**
 * Writes the approved rank onto the roster. Kept as a separate,
 * deliberate step rather than a side effect of approval: the rank a
 * cadet wears changes at a ceremony, not at the moment a signature
 * lands, and Personnel is the office that decides when that is.
 */
export async function applyRankToRoster(caseId: string, rankLabel: string) {
  const session = await assertPagePermission("promotion-tracker", "edit");

  const record = await prisma.promotionCase.findUnique({ where: { id: caseId } });
  if (!record) throw new Error("That promotion case no longer exists.");
  if (record.stage !== "approved") throw new Error("Only an approved promotion can be applied to the roster.");

  await prisma.rosterEntry.update({
    where: { id: record.rosterEntryId },
    data: { rank: rankLabel }
  });

  await logActivity(session.user.id, "promotion-case.rank-applied", "RosterEntry", record.rosterEntryId, {
    rankLabel,
    caseId
  });
  revalidateAll();
  revalidatePath("/dashboard/personnel");
  revalidatePath("/dashboard/roster");
}

export async function updateCaseNotes(caseId: string, notes: string) {
  const session = await assertPagePermission("promotion-tracker", "edit");

  await prisma.promotionCase.update({ where: { id: caseId }, data: { notes: notes.trim() || null } });
  await logActivity(session.user.id, "promotion-case.note-updated", "PromotionCase", caseId);
  revalidateAll();
}

export async function deletePromotionCase(caseId: string) {
  const session = await assertPagePermission("promotion-tracker", "edit");

  await prisma.promotionCase.delete({ where: { id: caseId } });
  await logActivity(session.user.id, "promotion-case.deleted", "PromotionCase", caseId);
  revalidateAll();
}
