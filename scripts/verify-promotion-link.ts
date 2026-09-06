/**
 * scripts/verify-promotion-link.ts
 *
 * Proves the portal test -> tracker link end to end against the real
 * schema, inside a transaction that is ALWAYS rolled back. Nothing it
 * creates survives, so it is safe to run against the live unit database.
 *
 *     npx tsx scripts/verify-promotion-link.ts
 */

import { prisma } from "../lib/prisma";
import { linkAttemptToOpenCase } from "../lib/promotion-link";

const ROLLBACK = "intentional rollback";

type Check = { name: string; pass: boolean; detail: string };

async function main() {
  const checks: Check[] = [];

  try {
    await prisma.$transaction(async (tx) => {
      const stamp = `verify-${Date.now()}`;

      const user = await tx.user.create({
        data: {
          name: "Verify Cadet",
          email: `${stamp}@example.invalid`,
          passwordHash: "x",
          status: "approved",
          rosterEntry: { create: { firstName: "Verify", lastName: "Cadet", flight: "Zulu", rank: "C/AB" } }
        },
        include: { rosterEntry: true }
      });
      const rosterEntryId = user.rosterEntry!.id;

      // A question of each kind, so one attempt can be fully auto-graded
      // and another can carry an unmarked written answer.
      const mcq = await tx.promotionTestQuestion.create({
        data: { rank: 5, order: 9001, type: "multiple_choice", questionText: `${stamp} mc`, correctChoice: "A", points: 1,
                choiceA: "a", choiceB: "b", choiceC: "c", choiceD: "d" }
      });
      const written = await tx.promotionTestQuestion.create({
        data: { rank: 5, order: 9002, type: "short_answer", questionText: `${stamp} written`, points: 1 }
      });

      /* ---- case 1: fully auto-graded attempt ---------------------- */
      const caseA = await tx.promotionCase.create({
        data: { rosterEntryId, targetRank: 5, stage: "testing", attemptNumber: 1 }
      });
      const attemptA = await tx.promotionTestAttempt.create({
        data: { userId: user.id, rank: 5, score: 1, totalQuestions: 1 }
      });
      await tx.promotionTestResponse.create({
        data: { attemptId: attemptA.id, questionId: mcq.id, selectedChoice: "A", awardedPoints: 1, gradedAt: new Date() }
      });

      const resultA = await linkAttemptToOpenCase(attemptA.id, tx);
      const afterA = await tx.promotionCase.findUnique({ where: { id: caseA.id } });

      checks.push({
        name: "auto-graded attempt links and scores the case",
        pass:
          resultA?.caseId === caseA.id &&
          resultA.autoScored === true &&
          afterA?.stage === "grading" &&
          afterA?.onlineAttemptId === attemptA.id &&
          afterA?.score === 1 &&
          afterA?.totalPoints === 1,
        detail: `stage=${afterA?.stage} score=${afterA?.score}/${afterA?.totalPoints} autoScored=${resultA?.autoScored}`
      });

      /* ---- case 2: attempt with an unmarked written answer -------- */
      const caseB = await tx.promotionCase.create({
        data: { rosterEntryId, targetRank: 6, stage: "testing", attemptNumber: 1 }
      });
      const attemptB = await tx.promotionTestAttempt.create({
        data: { userId: user.id, rank: 6, score: 1, totalQuestions: 2 }
      });
      await tx.promotionTestResponse.createMany({
        data: [
          { attemptId: attemptB.id, questionId: mcq.id, selectedChoice: "A", awardedPoints: 1, gradedAt: new Date() },
          { attemptId: attemptB.id, questionId: written.id, writtenAnswer: "words", awardedPoints: null }
        ]
      });

      const resultB = await linkAttemptToOpenCase(attemptB.id, tx);
      const afterB = await tx.promotionCase.findUnique({ where: { id: caseB.id } });

      checks.push({
        name: "half-graded attempt links but is left UNSCORED for a grader",
        pass:
          resultB?.caseId === caseB.id &&
          resultB.autoScored === false &&
          resultB.ungradedWritten === 1 &&
          afterB?.stage === "grading" &&
          afterB?.onlineAttemptId === attemptB.id &&
          afterB?.score === null,
        detail: `stage=${afterB?.stage} score=${afterB?.score} ungradedWritten=${resultB?.ungradedWritten}`
      });

      /* ---- case 3: an attempt already linked is not stolen -------- */
      const caseC = await tx.promotionCase.create({
        data: { rosterEntryId, targetRank: 5, stage: "testing", attemptNumber: 2 }
      });
      const resultC = await linkAttemptToOpenCase(attemptA.id, tx);
      const afterC = await tx.promotionCase.findUnique({ where: { id: caseC.id } });

      checks.push({
        name: "an already-linked attempt is not re-used by a second case",
        pass: resultC === null && afterC?.onlineAttemptId === null && afterC?.stage === "testing",
        detail: `result=${resultC === null ? "null" : "LINKED"} secondCaseStage=${afterC?.stage}`
      });

      /* ---- case 4: no open case -> no link, no crash -------------- */
      const attemptD = await tx.promotionTestAttempt.create({
        data: { userId: user.id, rank: 9, score: 1, totalQuestions: 1 }
      });
      const resultD = await linkAttemptToOpenCase(attemptD.id, tx);

      checks.push({
        name: "attempt with no open case links nothing and does not throw",
        pass: resultD === null,
        detail: `result=${resultD === null ? "null" : "LINKED"}`
      });

      /* ---- case 5: a case already scored is not overwritten ------- */
      const caseE = await tx.promotionCase.create({
        data: { rosterEntryId, targetRank: 7, stage: "grading", attemptNumber: 1, score: 88, totalPoints: 100 }
      });
      const attemptE = await tx.promotionTestAttempt.create({
        data: { userId: user.id, rank: 7, score: 3, totalQuestions: 10 }
      });
      const resultE = await linkAttemptToOpenCase(attemptE.id, tx);
      const afterE = await tx.promotionCase.findUnique({ where: { id: caseE.id } });

      checks.push({
        name: "a case with a score already recorded is left alone",
        pass: resultE === null && afterE?.score === 88,
        detail: `result=${resultE === null ? "null" : "LINKED"} score=${afterE?.score}`
      });

      throw new Error(ROLLBACK);
    });
  } catch (e) {
    if (!(e instanceof Error) || e.message !== ROLLBACK) throw e;
  }

  let failed = 0;
  for (const c of checks) {
    if (!c.pass) failed++;
    console.log(`${c.pass ? "PASS" : "FAIL"}  ${c.name}\n        ${c.detail}`);
  }
  console.log(`\n${checks.length - failed}/${checks.length} checks passed (transaction rolled back — no data kept)`);
  await prisma.$disconnect();
  if (failed) process.exit(1);
}

main();
