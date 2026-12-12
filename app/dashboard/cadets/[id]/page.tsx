export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePagePermission } from "@/lib/permissions-server";
import { canEdit } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { RANK_NAMES } from "@/lib/promotion-ranks";
import { STAGE_INFO, gradingDeptName, scorePercent } from "@/lib/promotion-process";
import { getPromotionReason } from "@/lib/promotion-reasons";
import CadetComments, { type CommentRecord } from "./CadetComments";
import LinkAccount, { type AccountOption } from "./LinkAccount";

/**
 * One cadet's whole file, pulled from every table that already knows
 * something about them: roster, promotion cases, online test attempts,
 * Question of the Day, event attendance, flight evaluations, and staff
 * comments.
 *
 * The point of putting them on one page is that a promotion decision
 * currently requires opening five screens; a Superintendent asked to
 * sign should be able to see the whole basis for the recommendation
 * without leaving the page.
 */
export default async function CadetProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requirePagePermission("cadet-profiles", "view");
  const editable = canEdit(session.user.roles, "cadet-profiles");

  const cadet = await prisma.rosterEntry.findUnique({
    where: { id },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          status: true,
          roles: { include: { role: { select: { name: true, kind: true } } } },
          promotionTestAttempts: { orderBy: { submittedAt: "desc" } },
          dailyQuestionAnswers: {
            orderBy: { submittedAt: "desc" },
            take: 50,
            select: {
              id: true,
              awardedPoints: true,
              submittedAt: true,
              question: { select: { questionText: true, points: true, scheduledFor: true } }
            }
          }
        }
      },
      promotionCases: { orderBy: [{ targetRank: "asc" }, { attemptNumber: "asc" }] },
      flightEvaluations: {
        where: { OR: [{ staffEvaluation: null }, { staffEvaluation: { is: { deletedAt: null } } }] },
        include: { flightEvaluation: { select: { flight: true, evaluatedOn: true, sentToPersonnelAt: true } } },
        orderBy: { flightEvaluation: { evaluatedOn: "desc" } }
      },
      comments: {
        orderBy: { createdAt: "desc" },
        include: { author: { select: { id: true, name: true } } }
      },
      eventAttendance: { include: { event: true }, orderBy: { event: { date: "desc" } } }
    }
  });

  if (!cadet) notFound();

  // Approved accounts no roster entry has claimed yet. Only fetched for
  // staff who can edit, because it is a list of people's emails.
  const unlinkedAccounts: AccountOption[] = editable
    ? (
        await prisma.user.findMany({
          where: { status: "approved", rosterEntry: null },
          select: { id: true, name: true, email: true },
          orderBy: { name: "asc" }
        })
      ).map((u) => ({ id: u.id, name: u.name, email: u.email }))
    : [];

  const attempts = cadet.user?.promotionTestAttempts ?? [];
  const answers = cadet.user?.dailyQuestionAnswers ?? [];

  // Hours credited. hoursOverride wins when present — that is the whole
  // reason the column exists (a cadet who left early).
  const totalHours = cadet.eventAttendance.reduce(
    (sum, a) => sum + (a.hoursOverride ?? a.event.hours),
    0
  );

  const gradedAnswers = answers.filter((a) => a.awardedPoints !== null);
  const qotdEarned = gradedAnswers.reduce((s, a) => s + (a.awardedPoints ?? 0), 0);
  const qotdPossible = gradedAnswers.reduce((s, a) => s + a.question.points, 0);

  const comments: CommentRecord[] = cadet.comments.map((c) => ({
    id: c.id,
    body: c.body,
    authorName: c.author?.name ?? "Removed user",
    createdAt: c.createdAt.toISOString(),
    mine: c.authorId === session.user.id
  }));

  const approvedPromotions = cadet.promotionCases.filter((c) => c.stage === "approved");
  const openCase = cadet.promotionCases.find(
    (c) => c.stage !== "approved" && c.stage !== "denied"
  );

  return (
    <div className="dash-page">
      <p style={{ margin: "0 0 1rem" }}>
        <Link href="/dashboard/cadets" className="back-link">
          <i className="fa-solid fa-arrow-left" aria-hidden="true" /> All cadet profiles
        </Link>
      </p>

      <h1 className="dash-page__title">
        {cadet.rank ? `${cadet.rank} ` : ""}
        {cadet.firstName} {cadet.lastName}
      </h1>
      <p className="dash-page__subtitle">
        {[
          cadet.flight ? `${cadet.flight} Flight` : null,
          cadet.grade ? `Grade ${cadet.grade}` : null,
          cadet.positionTitle,
          cadet.active ? null : "Inactive"
        ]
          .filter(Boolean)
          .join(" · ") || "No roster details recorded."}
      </p>

      {/* -------- At a glance -------- */}
      <div className="cp-stats">
        <Stat label="Promotions approved" value={approvedPromotions.length} />
        <Stat label="Promotion attempts" value={cadet.promotionCases.length} />
        <Stat
          label="Test scores on file"
          value={cadet.promotionCases.filter((c) => c.score !== null).length + attempts.length}
        />
        <Stat label="Event hours" value={totalHours % 1 === 0 ? totalHours : totalHours.toFixed(1)} />
        <Stat
          label="Question of the Day"
          value={qotdPossible > 0 ? `${Math.round((qotdEarned / qotdPossible) * 100)}%` : "—"}
          sub={qotdPossible > 0 ? `${qotdEarned} / ${qotdPossible} pts` : `${answers.length} answered`}
        />
      </div>

      {openCase && (
        <p className="pub-callout" style={{ marginTop: 0 }}>
          <i className="fa-solid fa-hourglass-half" aria-hidden="true" /> Open promotion case:{" "}
          <strong>
            {RANK_NAMES[openCase.targetRank]
              ? `${RANK_NAMES[openCase.targetRank].payGrade} — ${RANK_NAMES[openCase.targetRank].name}`
              : `Rank ${openCase.targetRank}`}
          </strong>
          , attempt #{openCase.attemptNumber}, currently at{" "}
          <strong>{STAGE_INFO[openCase.stage].label}</strong> with the {STAGE_INFO[openCase.stage].owner}.{" "}
          <Link href="/dashboard/promotions/tracker">Open the tracker</Link>
        </p>
      )}

      {/* -------- Account -------- */}
      <section className="dash-card dash-card--full">
        <header className="dash-card__header">
          <h2>Portal account</h2>
        </header>
        {cadet.user ? (
          <dl className="cp-dl">
            <div>
              <dt>Name</dt>
              <dd>{cadet.user.name}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{cadet.user.email}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{cadet.user.status}</dd>
            </div>
            <div>
              <dt>Roles</dt>
              <dd>{cadet.user.roles.map((r) => r.role.name).join(", ") || "None assigned"}</dd>
            </div>
          </dl>
        ) : (
          <p className="content-block__empty">
            This cadet has no portal account linked, so anything they do in the portal &mdash; including promotion
            tests they sit themselves &mdash; cannot reach their promotion packet. Paper scores can still be entered
            on their behalf in the tracker.
          </p>
        )}

        {editable && (
          <LinkAccount
            rosterEntryId={cadet.id}
            linked={cadet.user ? { id: cadet.user.id, name: cadet.user.name, email: cadet.user.email } : null}
            candidates={unlinkedAccounts}
          />
        )}
      </section>

      {/* -------- Rank / promotion history -------- */}
      <section className="dash-card dash-card--full">
        <header className="dash-card__header">
          <h2>Rank history ({cadet.promotionCases.length} attempts)</h2>
        </header>
        {cadet.promotionCases.length === 0 ? (
          <p className="content-block__empty">No promotion cases have been opened for this cadet.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Rank tested for</th>
                <th>Attempt</th>
                <th>Date taken</th>
                <th>Score</th>
                <th>Graded by</th>
                <th>Stage</th>
                <th>Signed</th>
              </tr>
            </thead>
            <tbody>
              {cadet.promotionCases.map((c) => {
                const info = RANK_NAMES[c.targetRank];
                const pct = scorePercent(c.score, c.totalPoints);
                return (
                  <tr key={c.id}>
                    <td>{info ? `${info.payGrade} · ${info.name}` : `Rank ${c.targetRank}`}</td>
                    <td>#{c.attemptNumber}</td>
                    <td>{c.testTakenOn ? c.testTakenOn.toLocaleDateString() : "—"}</td>
                    <td>
                      {c.score !== null && c.totalPoints !== null
                        ? `${c.score} / ${c.totalPoints}${pct !== null ? ` (${pct}%)` : ""}`
                        : "—"}
                    </td>
                    <td>{gradingDeptName(c.gradingDept)}</td>
                    <td>
                      <span className={`trk-pill trk-pill--${c.stage}`}>{STAGE_INFO[c.stage].label}</span>
                    </td>
                    <td>
                      {c.signatureName ?? "—"}
                      {c.decidedAt ? (
                        <span className="info-card__meta"> · {c.decidedAt.toLocaleDateString()}</span>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {/* -------- Flight evaluations -------- */}
      <section className="dash-card dash-card--full">
        <header className="dash-card__header">
          <h2>Flight evaluations ({cadet.flightEvaluations.length})</h2>
        </header>
        {cadet.flightEvaluations.length === 0 ? (
          <p className="content-block__empty">This cadet has not appeared on a flight evaluation yet.</p>
        ) : (
          <ul className="cp-evals">
            {cadet.flightEvaluations.map((fe) => {
              const reasons = Array.isArray(fe.reasons) ? (fe.reasons as unknown[]) : [];
              return (
                <li key={fe.id} className="cp-eval">
                  <p className="cp-eval__head">
                    <strong>{fe.flightEvaluation.flight} Flight</strong>{" "}
                    <span className="info-card__meta">
                      {fe.flightEvaluation.evaluatedOn.toLocaleDateString()}
                      {fe.flightEvaluation.sentToPersonnelAt ? " · sent to Personnel" : " · draft"}
                    </span>
                    <span className={`trk-pill ${fe.readyForPromotion ? "trk-pill--approved" : "trk-pill--denied"}`}>
                      {fe.readyForPromotion ? "Ready" : "Not ready"}
                    </span>
                  </p>
                  {reasons.length > 0 && (
                    <ul className="fe-record__reasons">
                      {reasons.map((r, i) =>
                        typeof r === "string" ? <li key={i}>{getPromotionReason(r)?.label ?? r}</li> : null
                      )}
                    </ul>
                  )}
                  {fe.note && <p className="fe-record__note">{fe.note}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* -------- Online test attempts -------- */}
      <section className="dash-card dash-card--full">
        <header className="dash-card__header">
          <h2>Online promotion tests ({attempts.length})</h2>
        </header>
        {attempts.length === 0 ? (
          <p className="content-block__empty">No online tests submitted.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Score</th>
                <th>Submitted</th>
              </tr>
            </thead>
            <tbody>
              {attempts.map((a) => {
                const info = RANK_NAMES[a.rank];
                const pct = scorePercent(a.score, a.totalQuestions);
                return (
                  <tr key={a.id}>
                    <td>{info ? `${info.payGrade} · ${info.name}` : `Rank ${a.rank}`}</td>
                    <td>
                      {a.score} / {a.totalQuestions}
                      {pct !== null ? ` (${pct}%)` : ""}
                    </td>
                    <td>{a.submittedAt.toLocaleDateString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {/* -------- Events -------- */}
      <section className="dash-card dash-card--full">
        <header className="dash-card__header">
          <h2>
            Events attended ({cadet.eventAttendance.length}) &middot;{" "}
            {totalHours % 1 === 0 ? totalHours : totalHours.toFixed(1)} hours
          </h2>
        </header>
        {cadet.eventAttendance.length === 0 ? (
          <p className="content-block__empty">No event attendance recorded.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Event</th>
                <th>Type</th>
                <th>Date</th>
                <th>Hours</th>
              </tr>
            </thead>
            <tbody>
              {cadet.eventAttendance.map((a) => (
                <tr key={a.id}>
                  <td>{a.event.title}</td>
                  <td>{a.event.type.replace(/_/g, " ")}</td>
                  <td>{a.event.date.toLocaleDateString()}</td>
                  <td>{a.hoursOverride ?? a.event.hours}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* -------- Staff comments -------- */}
      <CadetComments rosterEntryId={cadet.id} initialComments={comments} editable={editable} />
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="cp-stat">
      <span className="cp-stat__n">{value}</span>
      <span className="cp-stat__label">{label}</span>
      {sub && <span className="cp-stat__sub">{sub}</span>}
    </div>
  );
}
