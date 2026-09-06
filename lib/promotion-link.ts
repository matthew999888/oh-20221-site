/**
 * lib/promotion-link.ts
 *
 * The join between a cadet taking a promotion test in the portal and the
 * Personnel Officer's tracker.
 *
 * Before this existed the two halves of step 2/3 were connected by hand:
 * a cadet submitted a test, and Personnel had to notice, find the case,
 * and click "link an online attempt". A test that nobody linked simply
 * never reached the Superintendent. Linking on submission means the
 * portal test IS the step-2 handoff rather than a parallel record of it.
 *
 * Deliberately NOT a server action: it runs inside the submit action
 * that already owns the request, and the tracker calls it too.
 */

import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/** Stages a case can be sitting in when an online attempt should attach. */
const LINKABLE_STAGES = ["flight_evaluation", "testing", "grading"] as const;

export type AttemptLinkResult = {
  caseId: string;
  /** True when every question was machine-gradable, so the score is final. */
  autoScored: boolean;
  /** Written answers still needing a human. Zero when autoScored. */
  ungradedWritten: number;
};

/**
 * Attaches a submitted attempt to that cadet's open case for the same
 * rank, and advances the case to grading.
 *
 * Returns null when there is nothing to attach to — the cadet has no
 * roster entry, or no open case for this rank. That is not an error: a
 * cadet may sit a test before Personnel has opened anything, and the
 * tracker surfaces those unattached attempts so Personnel can open a
 * case from one in a single click.
 *
 * Scoring rule: `score` on the attempt counts only the multiple-choice
 * questions the server could grade. If the test has written questions,
 * the case is left UNSCORED on purpose — the tracker blocks forwarding
 * an unscored case to the Superintendent, which is exactly the right
 * behaviour for a test that is half-graded. Writing the partial number
 * into the case would look final and quietly under-report the cadet.
 */
export async function linkAttemptToOpenCase(
  attemptId: string,
  // Accepts a transaction client so a caller that is already inside
  // $transaction links within it rather than opening a second connection.
  client: PrismaClient | Prisma.TransactionClient = prisma
): Promise<AttemptLinkResult | null> {
  const attempt = await client.promotionTestAttempt.findUnique({
    where: { id: attemptId },
    include: {
      user: { select: { rosterEntry: { select: { id: true } } } },
      responses: { select: { awardedPoints: true } },
      promotionCase: { select: { id: true } }
    }
  });

  if (!attempt) return null;
  // Already attached — re-running submit or a retry must not steal the
  // attempt from the case it is already satisfying.
  if (attempt.promotionCase) return null;

  const rosterEntryId = attempt.user.rosterEntry?.id;
  if (!rosterEntryId) return null;

  const candidates = await client.promotionCase.findMany({
    where: {
      rosterEntryId,
      targetRank: attempt.rank,
      stage: { in: [...LINKABLE_STAGES] },
      onlineAttemptId: null,
      score: null
    },
    orderBy: { createdAt: "desc" }
  });

  // A case Personnel has already ordered testing for is the one this
  // attempt answers, so it wins over an older case still sitting at step
  // 1. Ordering by the enum column would sort by declaration order
  // instead, which puts flight_evaluation first — the wrong case.
  const openCase =
    candidates.find((c) => c.stage === "testing") ??
    candidates.find((c) => c.stage === "flight_evaluation") ??
    candidates[0];

  if (!openCase) return null;

  const ungradedWritten = attempt.responses.filter((r) => r.awardedPoints === null).length;
  const autoScored = ungradedWritten === 0;

  await client.promotionCase.update({
    where: { id: openCase.id },
    data: {
      stage: "grading",
      onlineAttemptId: attempt.id,
      testTakenOn: attempt.submittedAt,
      ...(autoScored
        ? { score: attempt.score, totalPoints: attempt.totalQuestions, gradedAt: new Date() }
        : {})
    }
  });

  return { caseId: openCase.id, autoScored, ungradedWritten };
}

/**
 * The multiple-choice subtotal a grader starts from when an online
 * attempt still has written answers to mark. Shown in the tracker so the
 * department is not re-marking questions the server already graded.
 */
export function autoGradedSubtotal(score: number, ungradedWritten: number, total: number) {
  return { earned: score, gradedOutOf: total - ungradedWritten, remaining: ungradedWritten };
}
