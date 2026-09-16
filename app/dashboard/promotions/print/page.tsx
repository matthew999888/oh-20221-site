export const dynamic = "force-dynamic";

import Link from "next/link";
import { requirePagePermission } from "@/lib/permissions-server";
import { canEdit } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { RANK_NAMES, TESTABLE_RANKS } from "@/lib/promotion-ranks";

/**
 * Index for the printable promotion tests. Gated at "view" on
 * promotion-tests-admin so a Flight Commander — who administers tests
 * but does not grade them — can print a blank paper. The answer key is
 * gated separately at "edit" on the same key, inside the rank route.
 */
export default async function PrintPromotionTestsIndex() {
  const session = await requirePagePermission("promotion-tests-admin", "view");
  const canSeeAnswerKey = canEdit(session.user.roles, "promotion-tests-admin");

  const counts = await prisma.promotionTestQuestion.groupBy({
    by: ["rank"],
    _count: { _all: true },
    _sum: { points: true }
  });

  const byRank = new Map(counts.map((c) => [c.rank, { questions: c._count._all, points: c._sum.points ?? 0 }]));

  return (
    <div className="dash-page">
      <h1 className="dash-page__title">Print Promotion Tests</h1>
      <p className="dash-page__subtitle">
        Paper copies of each rank test, for cadets who test off-line. Every sheet prints with a name/flight/date
        block and a detachable answer sheet, so the grading department can mark the answer sheet alone and hand the
        score to Personnel.
        {canSeeAnswerKey ? (
          <> You can also print the grader&rsquo;s answer key.</>
        ) : (
          <> The answer key is restricted to the departments that grade tests.</>
        )}
      </p>

      <div className="dash-grid">
        {TESTABLE_RANKS.map((rank) => {
          const info = RANK_NAMES[rank];
          const stats = byRank.get(rank);
          const empty = !stats || stats.questions === 0;

          return (
            <Link
              href={`/dashboard/promotions/print/${rank}`}
              key={rank}
              className="dash-card"
              style={{ textDecoration: "none", display: "block" }}
            >
              <header className="dash-card__header">
                <h2>
                  {info.payGrade} &middot; {info.name}
                </h2>
              </header>
              <p className="info-card__meta">{info.abbr}</p>
              <p className="content-block__empty">
                {empty ? (
                  "No questions written yet"
                ) : (
                  <>
                    <strong>{stats.questions}</strong> question{stats.questions === 1 ? "" : "s"} &middot;{" "}
                    {stats.points} point{stats.points === 1 ? "" : "s"}
                  </>
                )}
              </p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
