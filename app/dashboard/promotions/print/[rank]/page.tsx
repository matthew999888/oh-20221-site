export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePagePermission } from "@/lib/permissions-server";
import { canEdit } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { RANK_NAMES, isTestableRank } from "@/lib/promotion-ranks";
import PrintableTest, { type PrintableQuestion } from "./PrintableTest";

/**
 * Server side of the printable test.
 *
 * The permission split matters: "view" on promotion-tests-admin gets you
 * the blank test (a Flight Commander administering it), "edit" gets you
 * the answer key as well (the department grading it). The key is only
 * SELECTed when the caller is entitled to it, so it is never in the page
 * payload for someone who could have found it in devtools — the same
 * reasoning as the online test route.
 */
export default async function PrintPromotionTestPage({
  params
}: {
  params: Promise<{ rank: string }>;
}) {
  const { rank: rankParam } = await params;
  const rank = parseInt(rankParam, 10);
  if (!isTestableRank(rank)) notFound();

  const session = await requirePagePermission("promotion-tests-admin", "view");
  const canSeeAnswerKey = canEdit(session.user.roles, "promotion-tests-admin");
  const info = RANK_NAMES[rank];

  const rows = await prisma.promotionTestQuestion.findMany({
    where: { rank },
    orderBy: { order: "asc" },
    select: {
      id: true,
      order: true,
      questionText: true,
      type: true,
      points: true,
      choiceA: true,
      choiceB: true,
      choiceC: true,
      choiceD: true,
      correctChoice: canSeeAnswerKey,
      answerKey: canSeeAnswerKey
    }
  });

  const questions: PrintableQuestion[] = rows.map((q) => ({
    id: q.id,
    questionText: q.questionText,
    type: q.type,
    points: q.points,
    choiceA: q.choiceA,
    choiceB: q.choiceB,
    choiceC: q.choiceC,
    choiceD: q.choiceD,
    correctChoice: canSeeAnswerKey ? q.correctChoice ?? null : null,
    answerKey: canSeeAnswerKey ? q.answerKey ?? null : null
  }));

  const totalPoints = questions.reduce((sum, q) => sum + q.points, 0);

  return (
    <div className="dash-page">
      <p className="print-toolbar no-print" style={{ justifyContent: "flex-start", margin: "0 0 1rem" }}>
        <Link href="/dashboard/promotions/print" className="back-link">
          <i className="fa-solid fa-arrow-left" aria-hidden="true" /> All printable tests
        </Link>
      </p>

      {questions.length === 0 ? (
        <>
          <h1 className="dash-page__title">
            {info.payGrade} &middot; {info.name} Promotion Test
          </h1>
          <p className="content-block__empty">
            This test has no questions yet. Add them in the{" "}
            <Link href="/dashboard/promotions/manage">Promotion Test Builder</Link>, then come back to print it.
          </p>
        </>
      ) : (
        <PrintableTest
          rankLabel={`${info.payGrade} — ${info.name} (${info.abbr})`}
          questions={questions}
          totalPoints={totalPoints}
          canSeeAnswerKey={canSeeAnswerKey}
        />
      )}
    </div>
  );
}
