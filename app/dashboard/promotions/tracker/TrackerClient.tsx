"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { PromotionStage } from "@prisma/client";
import { RANK_NAMES, TESTABLE_RANKS } from "@/lib/promotion-ranks";
import { ACTIVE_STAGES, GRADING_DEPARTMENTS, STAGE_INFO, gradingDeptName, scorePercent } from "@/lib/promotion-process";
import { getPromotionReason } from "@/lib/promotion-reasons";
import {
  openPromotionCase,
  openCaseFromAttempt,
  orderTest,
  sendForGrading,
  recordScore,
  linkOnlineAttempt,
  sendToSuperintendent,
  decideCase,
  applyRankToRoster,
  updateCaseNotes,
  deletePromotionCase
} from "./_actions";

export type CaseRecord = {
  id: string;
  rosterEntryId: string;
  cadetName: string;
  cadetFlight: string | null;
  cadetRank: string | null;
  fromRank: number | null;
  targetRank: number;
  attemptNumber: number;
  stage: PromotionStage;
  testOrderedAt: string | null;
  testTakenOn: string | null;
  score: number | null;
  totalPoints: number | null;
  gradingDept: string | null;
  gradedAt: string | null;
  onlineAttemptId: string | null;
  submittedToSuptAt: string | null;
  decidedAt: string | null;
  signatureName: string | null;
  decisionNote: string | null;
  notes: string;
  flightEvalFlight: string | null;
  flightEvalReasons: string[];
  flightEvalNote: string | null;
  staffEvaluationId?: string;
};

export type RosterCadet = { id: string; name: string; flight: string | null; rank: string | null };

export type PendingEvaluation = {
  flightEvaluationCadetId: string;
  rosterEntryId: string;
  cadetName: string;
  cadetRank: string | null;
  flight: string;
  evaluatedOn: string;
  ready: boolean;
  readiness: string | null;
  reasons: string[];
  note: string;
  staffEvaluationId?: string;
};

type UnmatchedEvaluation = { id: string; cadetName: string; cadetFlight: string | null; evalDate: string };

export type OnlineAttemptOption = {
  id: string;
  rosterEntryId: string;
  cadetName: string;
  rank: number;
  score: number;
  total: number;
  /** Written answers on this attempt that no human has marked yet. */
  ungradedWritten: number;
  submittedAt: string;
};

/** A portal test submitted by a cadet who had no open case to attach to. */
export type UnmatchedAttempt = OnlineAttemptOption;

const TRACKER_SECTIONS = {
  open: { label: "Open Promotions", stages: ["flight_evaluation", "testing"] as PromotionStage[] },
  review: { label: "Grading and Review", stages: ["grading", "superintendent_review"] as PromotionStage[] }
};

function evaluationHref(id: string) {
  return `/dashboard/forms/staff-evaluation?evaluation=${encodeURIComponent(id)}#evaluation-${encodeURIComponent(id)}`;
}

const today = () => new Date().toISOString().slice(0, 10);

export default function TrackerClient({
  initialCases,
  roster,
  pendingEvaluations,
  unmatchedEvaluations,
  onlineAttempts,
  unmatchedAttempts,
  orphanAttemptCount,
  editable,
  isSuperintendent
}: {
  initialCases: CaseRecord[];
  roster: RosterCadet[];
  pendingEvaluations: PendingEvaluation[];
  unmatchedEvaluations: UnmatchedEvaluation[];
  onlineAttempts: OnlineAttemptOption[];
  unmatchedAttempts: UnmatchedAttempt[];
  orphanAttemptCount: number;
  editable: boolean;
  isSuperintendent: boolean;
}) {
  const [cases, setCases] = useState(initialCases);
  const [section, setSection] = useState<keyof typeof TRACKER_SECTIONS>("open");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // Finding one cadet used to mean reading four columns. These narrow
  // the board and the history together, because "where is Rice's packet"
  // is the same question on both tabs.
  const [query, setQuery] = useState("");
  const [flightFilter, setFlightFilter] = useState("");
  const [stageFilter, setStageFilter] = useState<PromotionStage | "">("");

  const flightOptions = useMemo(
    () => Array.from(new Set(cases.map((c) => c.cadetFlight).filter((f): f is string => Boolean(f)))).sort(),
    [cases]
  );

  const visibleCases = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cases.filter((c) => {
      if (q && !c.cadetName.toLowerCase().includes(q)) return false;
      if (flightFilter && c.cadetFlight !== flightFilter) return false;
      return true;
    });
  }, [cases, query, flightFilter]);

  const filtering = Boolean(query.trim() || flightFilter || stageFilter);

  const openRosterIds = useMemo(
    () => new Set(cases.filter((c) => ACTIVE_STAGES.includes(c.stage)).map((c) => c.rosterEntryId)),
    [cases]
  );

  const usedEvaluationIds = new Set(cases.filter((c) => c.stage !== "denied").map((c) => c.staffEvaluationId));
  const queue = pendingEvaluations.filter((p) =>
    p.staffEvaluationId ? !usedEvaluationIds.has(p.staffEvaluationId) : !openRosterIds.has(p.rosterEntryId)
  );

  async function run<T>(key: string, fn: () => Promise<T>, after?: (result: T) => void) {
    setBusy(key);
    setError(null);
    try {
      const result = await fn();
      after?.(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That action failed.");
    } finally {
      setBusy(null);
    }
  }

  function patchCase(id: string, next: Partial<CaseRecord>) {
    setCases((prev) => prev.map((c) => (c.id === id ? { ...c, ...next } : c)));
  }

  return (
    <>
      {error && <p className="field-error">{error}</p>}

      <div className="trk-tabs" role="group" aria-label="Promotion tracker sections">
        {(["open", "review"] as const).map((key) => (
          <button key={key} type="button" aria-pressed={section === key}
            className={`trk-tab ${section === key ? "trk-tab--active" : ""}`}
            onClick={() => { setSection(key); setStageFilter(""); }}>
            {TRACKER_SECTIONS[key].label}
          </button>
        ))}
      </div>

      <div className="trk-filters">
        <label className="form-label trk-filters__search">
          Find a cadet
          <input
            className="form-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Start typing a name…"
          />
        </label>
        <label className="form-label">
          Flight
          <select className="form-input" value={flightFilter} onChange={(e) => setFlightFilter(e.target.value)}>
            <option value="">All flights</option>
            {flightOptions.map((f) => (
              <option value={f} key={f}>
                {f}
              </option>
            ))}
          </select>
        </label>
          <label className="form-label">
            Show
            <select
              className="form-input"
              value={stageFilter}
              onChange={(e) => setStageFilter((e.target.value || "") as PromotionStage | "")}
            >
              <option value="">All stages in this section</option>
              {TRACKER_SECTIONS[section].stages.map((s) => (
                <option value={s} key={s}>
                  Step {STAGE_INFO[s].step} — {STAGE_INFO[s].label}
                </option>
              ))}
            </select>
          </label>
        {filtering && (
          <button
            className="btn-small"
            onClick={() => {
              setQuery("");
              setFlightFilter("");
              setStageFilter("");
            }}
          >
            Clear
          </button>
        )}
        {filtering && (
          <p className="trk-filters__count">
            {visibleCases.length} of {cases.length} case{cases.length === 1 ? "" : "s"}
          </p>
        )}
      </div>

      <section aria-label={TRACKER_SECTIONS[section].label}>
        {section === "open" && <>
          <QueueSection
            queue={queue}
            unmatchedEvaluations={unmatchedEvaluations}
            openRosterIds={openRosterIds}
            editable={editable}
            busy={busy}
            onOpen={(p, targetRank) =>
              run(
                `open-${p.flightEvaluationCadetId}`,
                () =>
                  openPromotionCase({
                    rosterEntryId: p.rosterEntryId,
                    targetRank,
                    fromRank: null,
                    flightEvaluationCadetId: p.flightEvaluationCadetId
                  }),
                (id) =>
                  setCases((prev) => [
                    {
                      id,
                      rosterEntryId: p.rosterEntryId,
                      cadetName: p.cadetName,
                      cadetFlight: p.flight,
                      cadetRank: p.cadetRank,
                      fromRank: null,
                      targetRank,
                      attemptNumber:
                        prev.filter((c) => c.rosterEntryId === p.rosterEntryId && c.targetRank === targetRank)
                          .length + 1,
                      stage: "flight_evaluation",
                      testOrderedAt: null,
                      testTakenOn: null,
                      score: null,
                      totalPoints: null,
                      gradingDept: null,
                      gradedAt: null,
                      onlineAttemptId: null,
                      submittedToSuptAt: null,
                      decidedAt: null,
                      signatureName: null,
                      decisionNote: null,
                      notes: "",
                      flightEvalFlight: p.flight,
                      flightEvalReasons: p.reasons,
                      flightEvalNote: p.note,
                      staffEvaluationId: p.staffEvaluationId
                    },
                    ...prev
                  ])
              )
            }
          />

          <UnmatchedAttempts
            attempts={unmatchedAttempts}
            orphanAttemptCount={orphanAttemptCount}
            editable={editable}
            busy={busy}
            run={run}
          />

          {editable && <ManualOpen roster={roster} setCases={setCases} setError={setError} />}
        </>}

          <ProcessBoard
            cases={visibleCases}
            columns={stageFilter ? [stageFilter] : TRACKER_SECTIONS[section].stages}
            showCompleted={section === "review" && !stageFilter}
            editable={editable}
            isSuperintendent={isSuperintendent}
            onlineAttempts={onlineAttempts}
            busy={busy}
            run={run}
            patchCase={patchCase}
            setCases={setCases}
          />
        {section === "review" && !stageFilter && (
          <details className="staff-evaluation-record">
            <summary><strong>Cadet ranking history</strong></summary>
            <RankingHistory cases={visibleCases} />
          </details>
        )}
      </section>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Step 2 queue — forms that arrived from flight commanders             */
/* ------------------------------------------------------------------ */

function QueueSection({
  queue,
  unmatchedEvaluations,
  openRosterIds,
  editable,
  busy,
  onOpen
}: {
  queue: PendingEvaluation[];
  unmatchedEvaluations: UnmatchedEvaluation[];
  openRosterIds: Set<string>;
  editable: boolean;
  busy: string | null;
  onOpen: (p: PendingEvaluation, targetRank: number) => void;
}) {
  const [ranks, setRanks] = useState<Record<string, number>>({});

  return (
    <section className="dash-card dash-card--full">
      <header className="dash-card__header">
        <h2>Evaluations sent to Personnel ({queue.length + unmatchedEvaluations.length})</h2>
      </header>
      <p className="content-block__empty">
        Review the evaluations below. Open a case to start testing for a cadet marked ready.
      </p>

      {unmatchedEvaluations.length > 0 && (
        <ul className="trk-queue">
          {unmatchedEvaluations.map((evaluation) => (
            <li className="trk-queue__item" key={evaluation.id}>
              <div>
                <strong>{evaluation.cadetName}</strong>
                <p className="info-card__meta">
                  {evaluation.cadetFlight ? `${evaluation.cadetFlight} Flight · ` : ""}
                  {new Date(`${evaluation.evalDate}T00:00:00`).toLocaleDateString()} · Awaiting roster match
                </p>
                <Link href={evaluationHref(evaluation.id)}>View full evaluation</Link>
              </div>
            </li>
          ))}
        </ul>
      )}
      {queue.length === 0 && unmatchedEvaluations.length === 0 && (
        <p className="content-block__empty">No evaluations are waiting for review.</p>
      )}
      {queue.length > 0 && (
        <ul className="trk-queue">
          {queue.map((p) => (
            <li className="trk-queue__item" key={p.flightEvaluationCadetId}>
              <div>
                <strong>{p.cadetName}</strong>
                <span className="info-card__meta">
                  {" "}
                  · {p.flight} Flight · {p.cadetRank ?? "no rank"} · evaluated{" "}
                  {new Date(`${p.evaluatedOn}T00:00:00`).toLocaleDateString()}
                </span>
                {!p.ready && <p>{p.readiness === "not-ready" ? "Not ready for promotion" : "Readiness not recorded"}</p>}
                {p.ready && openRosterIds.has(p.rosterEntryId) && <p>This cadet already has an open promotion case.</p>}
                {p.reasons.length > 0 && (
                  <ul className="fe-record__reasons">
                    {p.reasons.map((r) => (
                      <li key={r}>{getPromotionReason(r)?.label ?? r}</li>
                    ))}
                  </ul>
                )}
                {p.note && <p className="fe-record__note">{p.note}</p>}
                {p.staffEvaluationId && <Link href={evaluationHref(p.staffEvaluationId)}>View full evaluation</Link>}
              </div>

              {editable && p.ready && !openRosterIds.has(p.rosterEntryId) && (
                <div className="trk-queue__actions">
                  <label className="form-label">
                    Testing for
                    <select
                      className="form-input"
                      value={ranks[p.flightEvaluationCadetId] ?? ""}
                      onChange={(e) =>
                        setRanks((prev) => ({ ...prev, [p.flightEvaluationCadetId]: Number(e.target.value) }))
                      }
                    >
                      <option value="">Select rank…</option>
                      {TESTABLE_RANKS.map((r) => (
                        <option value={r} key={r}>
                          {RANK_NAMES[r].payGrade} — {RANK_NAMES[r].name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="btn-small btn-small--primary"
                    disabled={!ranks[p.flightEvaluationCadetId] || busy === `open-${p.flightEvaluationCadetId}`}
                    onClick={() => onOpen(p, ranks[p.flightEvaluationCadetId])}
                  >
                    Open case
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Portal tests that arrived before anyone opened a case                */
/* ------------------------------------------------------------------ */

/**
 * A cadet can sit a promotion test in the portal whenever they are
 * eligible, including before Personnel has opened a case. Those attempts
 * used to be invisible here — they existed only on the scores page, and
 * the cadet's work sat unused until somebody happened to look.
 */
function UnmatchedAttempts({
  attempts,
  orphanAttemptCount,
  editable,
  busy,
  run
}: {
  attempts: UnmatchedAttempt[];
  orphanAttemptCount: number;
  editable: boolean;
  busy: string | null;
  run: <T>(key: string, fn: () => Promise<T>, after?: (r: T) => void) => Promise<void>;
}) {
  const [dismissed, setDismissed] = useState<string[]>([]);
  const shown = attempts.filter((a) => !dismissed.includes(a.id));

  if (shown.length === 0 && orphanAttemptCount === 0) return null;

  return (
    <section className="dash-card dash-card--full">
      <header className="dash-card__header">
        <h2>Portal tests with no case ({shown.length})</h2>
      </header>

      {orphanAttemptCount > 0 && (
        <p className="trk-case__linked">
          <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /> {orphanAttemptCount} portal test
          {orphanAttemptCount === 1 ? " was" : "s were"} taken by accounts that are not linked to anyone on the
          roster, so {orphanAttemptCount === 1 ? "it cannot" : "they cannot"} be matched to a cadet. Link the account
          on that cadet&rsquo;s profile under <Link href="/dashboard/cadets">Cadet Profiles</Link> and the score will
          attach itself from then on.
        </p>
      )}
      {shown.length > 0 && (
        <p className="content-block__empty">
          These cadets took a rank test in the portal without an open promotion case, so there was nothing for the
          score to attach to. Opening a case here files the score with it in one step.
        </p>
      )}

      <ul className="trk-queue">
        {shown.map((a) => {
          const info = RANK_NAMES[a.rank];
          const pct = scorePercent(a.score, a.total);
          return (
            <li className="trk-queue__item" key={a.id}>
              <div>
                <strong>{a.cadetName}</strong>
                <span className="info-card__meta">
                  {" "}
                  · {info ? `${info.payGrade} · ${info.name}` : `Rank ${a.rank}`} · submitted{" "}
                  {new Date(`${a.submittedAt}T00:00:00`).toLocaleDateString()}
                </span>
                <p className="trk-case__score">
                  Auto-graded <strong>{a.score} / {a.total}</strong>
                  {pct !== null ? ` (${pct}%)` : ""}
                  {a.ungradedWritten > 0 && (
                    <span className="info-card__meta">
                      {" "}
                      · {a.ungradedWritten} written answer{a.ungradedWritten === 1 ? "" : "s"} still to mark
                    </span>
                  )}
                </p>
              </div>

              {editable && (
                <div className="trk-queue__actions">
                  <button
                    className="btn-small btn-small--primary"
                    disabled={busy === `fromattempt-${a.id}`}
                    onClick={() =>
                      run(`fromattempt-${a.id}`, () => openCaseFromAttempt(a.id), () =>
                        setDismissed((prev) => [...prev, a.id])
                      )
                    }
                  >
                    Open case with this score
                  </button>
                  <button className="btn-small" onClick={() => setDismissed((prev) => [...prev, a.id])}>
                    Ignore
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Open a case by hand, for paperwork that arrived off-cycle            */
/* ------------------------------------------------------------------ */

function ManualOpen({
  roster,
  setCases,
  setError
}: {
  roster: RosterCadet[];
  setCases: React.Dispatch<React.SetStateAction<CaseRecord[]>>;
  setError: (m: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [rosterEntryId, setRosterEntryId] = useState("");
  const [targetRank, setTargetRank] = useState<number | "">("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (!rosterEntryId || !targetRank) return;
    setSaving(true);
    setError(null);
    try {
      const cadet = roster.find((r) => r.id === rosterEntryId)!;
      const id = await openPromotionCase({ rosterEntryId, targetRank, fromRank: null, notes });
      setCases((prev) => [
        {
          id,
          rosterEntryId,
          cadetName: cadet.name,
          cadetFlight: cadet.flight,
          cadetRank: cadet.rank,
          fromRank: null,
          targetRank,
          attemptNumber: prev.filter((c) => c.rosterEntryId === rosterEntryId && c.targetRank === targetRank).length + 1,
          stage: "flight_evaluation",
          testOrderedAt: null,
          testTakenOn: null,
          score: null,
          totalPoints: null,
          gradingDept: null,
          gradedAt: null,
          onlineAttemptId: null,
          submittedToSuptAt: null,
          decidedAt: null,
          signatureName: null,
          decisionNote: null,
          notes,
          flightEvalFlight: null,
          flightEvalReasons: [],
          flightEvalNote: null
        },
        ...prev
      ]);
      setRosterEntryId("");
      setTargetRank("");
      setNotes("");
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open the case.");
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <div style={{ margin: "0 0 1.5rem" }}>
        <button className="btn-small" onClick={() => setOpen(true)}>
          <i className="fa-solid fa-plus" aria-hidden="true" /> Open a case manually
        </button>
      </div>
    );
  }

  return (
    <section className="dash-card dash-card--full">
      <header className="dash-card__header">
        <h2>Open a promotion case</h2>
      </header>
      <p className="content-block__empty">
        For paperwork that arrived outside the normal cycle. Cases opened here still run through all four steps.
      </p>

      <div className="form-row-between">
        <label className="form-label">
          Cadet
          <select className="form-input" value={rosterEntryId} onChange={(e) => setRosterEntryId(e.target.value)}>
            <option value="">Select cadet…</option>
            {roster.map((r) => (
              <option value={r.id} key={r.id}>
                {r.name}
                {r.flight ? ` — ${r.flight}` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="form-label">
          Testing for
          <select
            className="form-input"
            value={targetRank}
            onChange={(e) => setTargetRank(e.target.value ? Number(e.target.value) : "")}
          >
            <option value="">Select rank…</option>
            {TESTABLE_RANKS.map((r) => (
              <option value={r} key={r}>
                {RANK_NAMES[r].payGrade} — {RANK_NAMES[r].name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="form-label">
        Notes (optional)
        <input className="form-input" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>

      <div style={{ marginTop: "0.75rem", display: "flex", gap: "0.75rem" }}>
        <button className="btn-small btn-small--primary" onClick={submit} disabled={saving || !rosterEntryId || !targetRank}>
          {saving ? "Opening…" : "Open case"}
        </button>
        <button className="btn-small" onClick={() => setOpen(false)} disabled={saving}>
          Cancel
        </button>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* The board: one column per active stage, plus completed cases         */
/* ------------------------------------------------------------------ */

function ProcessBoard({
  cases,
  columns,
  showCompleted,
  editable,
  isSuperintendent,
  onlineAttempts,
  busy,
  run,
  patchCase,
  setCases
}: {
  cases: CaseRecord[];
  columns: PromotionStage[];
  showCompleted: boolean;
  editable: boolean;
  isSuperintendent: boolean;
  onlineAttempts: OnlineAttemptOption[];
  busy: string | null;
  run: <T>(key: string, fn: () => Promise<T>, after?: (r: T) => void) => Promise<void>;
  patchCase: (id: string, next: Partial<CaseRecord>) => void;
  setCases: React.Dispatch<React.SetStateAction<CaseRecord[]>>;
}) {
  const completed = cases.filter((c) => c.stage === "approved" || c.stage === "denied");

  return (
    <>
      <div className={`trk-board ${columns.length === 1 ? "trk-board--single" : ""}`}>
        {columns.map((stage) => {
          const info = STAGE_INFO[stage];
          const inStage = cases.filter((c) => c.stage === stage);
          return (
            <section className="trk-col" key={stage}>
              <header className="trk-col__head">
                <span className="trk-col__step">Step {info.step}</span>
                <h2 className="trk-col__title">{info.label}</h2>
                <p className="trk-col__owner">{info.owner}</p>
                <span className="trk-col__count">{inStage.length}</span>
              </header>

              {inStage.length === 0 ? (
                <p className="trk-col__empty">Nothing here.</p>
              ) : (
                inStage.map((c) => (
                  <CaseCard
                    key={c.id}
                    record={c}
                    editable={editable}
                    isSuperintendent={isSuperintendent}
                    onlineAttempts={onlineAttempts}
                    busy={busy}
                    run={run}
                    patchCase={patchCase}
                    setCases={setCases}
                  />
                ))
              )}
            </section>
          );
        })}
      </div>

      {showCompleted && <section className="dash-card dash-card--full">
        <header className="dash-card__header">
          <h2>Completed ({completed.length})</h2>
        </header>
        {completed.length === 0 ? (
          <p className="content-block__empty">No promotions have been decided yet.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Cadet</th>
                <th>Promoted to</th>
                <th>Attempt</th>
                <th>Score</th>
                <th>Decision</th>
                <th>Signed by</th>
                {editable && <th />}
              </tr>
            </thead>
            <tbody>
              {completed.map((c) => {
                const pct = scorePercent(c.score, c.totalPoints);
                const info = RANK_NAMES[c.targetRank];
                return (
                  <tr key={c.id}>
                    <td>
                      {c.cadetName}
                      {c.staffEvaluationId && <p><Link href={evaluationHref(c.staffEvaluationId)}>View evaluation</Link></p>}
                    </td>
                    <td>{info ? `${info.payGrade} · ${info.name}` : c.targetRank}</td>
                    <td>#{c.attemptNumber}</td>
                    <td>
                      {c.score !== null && c.totalPoints !== null ? (
                        <>
                          {c.score} / {c.totalPoints}
                          {pct !== null ? ` (${pct}%)` : ""}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <span className={`trk-pill trk-pill--${c.stage}`}>{STAGE_INFO[c.stage].label}</span>
                    </td>
                    <td>
                      {c.signatureName ?? "—"}
                      {c.decidedAt ? (
                        <span className="info-card__meta"> · {new Date(c.decidedAt).toLocaleDateString()}</span>
                      ) : null}
                    </td>
                    {editable && (
                      <td>
                        {c.stage === "approved" && info && (
                          <button
                            className="btn-small"
                            disabled={busy === `apply-${c.id}`}
                            onClick={() =>
                              run(`apply-${c.id}`, () => applyRankToRoster(c.id, info.abbr), () =>
                                patchCase(c.id, { cadetRank: info.abbr })
                              )
                            }
                          >
                            Apply {info.abbr} to roster
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* One case, with only the controls its current stage can act on        */
/* ------------------------------------------------------------------ */

function CaseCard({
  record,
  editable,
  isSuperintendent,
  onlineAttempts,
  busy,
  run,
  patchCase,
  setCases
}: {
  record: CaseRecord;
  editable: boolean;
  isSuperintendent: boolean;
  onlineAttempts: OnlineAttemptOption[];
  busy: string | null;
  run: <T>(key: string, fn: () => Promise<T>, after?: (r: T) => void) => Promise<void>;
  patchCase: (id: string, next: Partial<CaseRecord>) => void;
  setCases: React.Dispatch<React.SetStateAction<CaseRecord[]>>;
}) {
  const c = record;
  const info = RANK_NAMES[c.targetRank];

  // The attempt this case was satisfied by, when the cadet tested in the
  // portal. Its auto-graded subtotal seeds the score boxes so a grader
  // marking the written half is not re-entering the machine-graded half.
  const linkedAttempt = onlineAttempts.find((a) => a.id === c.onlineAttemptId) ?? null;

  const [dept, setDept] = useState(c.gradingDept ?? GRADING_DEPARTMENTS[0].slug);
  const [score, setScore] = useState(c.score?.toString() ?? linkedAttempt?.score.toString() ?? "");
  const [total, setTotal] = useState(c.totalPoints?.toString() ?? linkedAttempt?.total.toString() ?? "");
  const [takenOn, setTakenOn] = useState(c.testTakenOn ?? today());
  const [signature, setSignature] = useState("");
  const [decisionNote, setDecisionNote] = useState("");

  const cadetAttempts = onlineAttempts.filter(
    (a) => a.rosterEntryId === c.rosterEntryId && a.rank === c.targetRank
  );

  return (
    <article className="trk-case">
      <h3 className="trk-case__name">
        <Link href={`/dashboard/cadets/${c.rosterEntryId}`}>{c.cadetName}</Link>
      </h3>
      <p className="trk-case__meta">
        {info ? `${info.payGrade} · ${info.name}` : `Rank ${c.targetRank}`} · attempt #{c.attemptNumber}
        {c.cadetFlight ? ` · ${c.cadetFlight} Flight` : ""}
      </p>

      {c.staffEvaluationId && <Link href={evaluationHref(c.staffEvaluationId)}>View full evaluation</Link>}
      {(c.flightEvalReasons.length > 0 || c.flightEvalNote) && (
        <details className="trk-case__details">
          <summary>Why the commander put them up</summary>
          <ul className="fe-record__reasons">
            {c.flightEvalReasons.map((r) => (
              <li key={r}>{getPromotionReason(r)?.label ?? r}</li>
            ))}
          </ul>
          {c.flightEvalNote && <p className="fe-record__note">{c.flightEvalNote}</p>}
        </details>
      )}

      {c.score !== null && c.totalPoints !== null && (
        <p className="trk-case__score">
          Score <strong>{c.score} / {c.totalPoints}</strong>
          {scorePercent(c.score, c.totalPoints) !== null ? ` (${scorePercent(c.score, c.totalPoints)}%)` : ""}
          {c.gradingDept ? <span className="info-card__meta"> · {gradingDeptName(c.gradingDept)}</span> : null}
        </p>
      )}

      {linkedAttempt && (
        <p className="trk-case__linked">
          <i className="fa-solid fa-link" aria-hidden="true" /> Portal test{" "}
          {new Date(`${linkedAttempt.submittedAt}T00:00:00`).toLocaleDateString()} · auto-graded{" "}
          <strong>
            {linkedAttempt.score} / {linkedAttempt.total}
          </strong>
          {linkedAttempt.ungradedWritten > 0 && (
            <>
              {" "}
              · {linkedAttempt.ungradedWritten} written answer
              {linkedAttempt.ungradedWritten === 1 ? "" : "s"} still to mark
            </>
          )}
        </p>
      )}

      {editable && (
        <div className="trk-case__actions">
          {c.stage === "flight_evaluation" && (
            <button
              className="btn-small btn-small--primary"
              disabled={busy === `order-${c.id}`}
              onClick={() =>
                run(`order-${c.id}`, () => orderTest(c.id), () =>
                  patchCase(c.id, { stage: "testing", testOrderedAt: new Date().toISOString() })
                )
              }
            >
              Test ordered — notify commander
            </button>
          )}

          {c.stage === "testing" && (
            <>
              <label className="form-label">
                Grading department
                <select className="form-input" value={dept} onChange={(e) => setDept(e.target.value)}>
                  {GRADING_DEPARTMENTS.map((d) => (
                    <option value={d.slug} key={d.slug}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="btn-small btn-small--primary"
                disabled={busy === `grade-${c.id}`}
                onClick={() =>
                  run(`grade-${c.id}`, () => sendForGrading(c.id, dept), () =>
                    patchCase(c.id, { stage: "grading", gradingDept: dept })
                  )
                }
              >
                Sent for grading
              </button>
              {cadetAttempts.length > 0 && (
                <p className="trk-case__hint">
                  This cadet has an online attempt on file — you can link it instead once it reaches grading.
                </p>
              )}
            </>
          )}

          {c.stage === "grading" && (
            <>
              <div className="trk-case__scorerow">
                <label className="form-label">
                  Score
                  <input
                    className="form-input"
                    type="number"
                    min={0}
                    value={score}
                    onChange={(e) => setScore(e.target.value)}
                  />
                </label>
                <label className="form-label">
                  Out of
                  <input
                    className="form-input"
                    type="number"
                    min={1}
                    value={total}
                    onChange={(e) => setTotal(e.target.value)}
                  />
                </label>
              </div>
              <label className="form-label">
                Date taken
                <input
                  className="form-input"
                  type="date"
                  value={takenOn}
                  onChange={(e) => setTakenOn(e.target.value)}
                />
              </label>
              <label className="form-label">
                Graded by
                <select className="form-input" value={dept} onChange={(e) => setDept(e.target.value)}>
                  {GRADING_DEPARTMENTS.map((d) => (
                    <option value={d.slug} key={d.slug}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              {linkedAttempt && linkedAttempt.ungradedWritten > 0 && (
                <p className="trk-case__hint">
                  The boxes start at the machine-graded subtotal. Add the marks for the{" "}
                  {linkedAttempt.ungradedWritten} written answer
                  {linkedAttempt.ungradedWritten === 1 ? "" : "s"} and record the total.
                </p>
              )}
              <button
                className="btn-small"
                disabled={busy === `score-${c.id}` || !score || !total}
                onClick={() =>
                  run(
                    `score-${c.id}`,
                    () =>
                      recordScore(c.id, {
                        testTakenOn: takenOn,
                        score: Number(score),
                        totalPoints: Number(total),
                        gradingDept: dept
                      }),
                    () =>
                      patchCase(c.id, {
                        score: Number(score),
                        totalPoints: Number(total),
                        testTakenOn: takenOn,
                        gradingDept: dept,
                        gradedAt: new Date().toISOString()
                      })
                  )
                }
              >
                {linkedAttempt ? "Record final score" : "Record paper score"}
              </button>

              {cadetAttempts.length > 0 && (
                <details className="trk-case__details">
                  <summary>Link an online attempt instead</summary>
                  {cadetAttempts.map((a) => (
                    <button
                      key={a.id}
                      className="btn-small"
                      disabled={busy === `link-${a.id}`}
                      onClick={() =>
                        run(`link-${a.id}`, () => linkOnlineAttempt(c.id, a.id), () =>
                          patchCase(c.id, {
                            testTakenOn: a.submittedAt,
                            onlineAttemptId: a.id,
                            // Only a fully machine-graded attempt carries a
                            // final score; mirrors linkOnlineAttempt.
                            ...(a.ungradedWritten === 0
                              ? { score: a.score, totalPoints: a.total, gradedAt: new Date().toISOString() }
                              : {})
                          })
                        )
                      }
                    >
                      {a.submittedAt} — {a.score}/{a.total}
                      {a.ungradedWritten > 0 ? ` (+${a.ungradedWritten} to mark)` : ""}
                    </button>
                  ))}
                </details>
              )}

              <button
                className="btn-small btn-small--primary"
                disabled={busy === `supt-${c.id}` || c.score === null}
                onClick={() =>
                  run(`supt-${c.id}`, () => sendToSuperintendent(c.id), () =>
                    patchCase(c.id, {
                      stage: "superintendent_review",
                      submittedToSuptAt: new Date().toISOString()
                    })
                  )
                }
              >
                Send to Superintendent
              </button>
              {c.score === null && (
                <p className="trk-case__hint">Record the score before forwarding the packet.</p>
              )}
            </>
          )}

          {c.stage === "superintendent_review" &&
            (isSuperintendent ? (
              <>
                <label className="form-label">
                  Sign (type your name)
                  <input
                    className="form-input"
                    value={signature}
                    onChange={(e) => setSignature(e.target.value)}
                    placeholder="Your full name"
                  />
                </label>
                <label className="form-label">
                  Comment (optional)
                  <input
                    className="form-input"
                    value={decisionNote}
                    onChange={(e) => setDecisionNote(e.target.value)}
                  />
                </label>
                <div className="trk-case__decide">
                  <button
                    className="btn-small btn-small--primary"
                    disabled={busy === `decide-${c.id}` || !signature.trim()}
                    onClick={() =>
                      run(`decide-${c.id}`, () => decideCase(c.id, "approved", signature, decisionNote), () =>
                        patchCase(c.id, {
                          stage: "approved",
                          signatureName: signature.trim(),
                          decisionNote: decisionNote.trim() || null,
                          decidedAt: new Date().toISOString()
                        })
                      )
                    }
                  >
                    Validate promotion
                  </button>
                  <button
                    className="btn-small"
                    disabled={busy === `decide-${c.id}` || !signature.trim()}
                    onClick={() =>
                      run(`decide-${c.id}`, () => decideCase(c.id, "denied", signature, decisionNote), () =>
                        patchCase(c.id, {
                          stage: "denied",
                          signatureName: signature.trim(),
                          decisionNote: decisionNote.trim() || null,
                          decidedAt: new Date().toISOString()
                        })
                      )
                    }
                  >
                    Deny
                  </button>
                </div>
              </>
            ) : (
              <p className="trk-case__hint">Waiting on the Superintendent&rsquo;s signature.</p>
            ))}

          <details className="trk-case__details">
            <summary>Notes</summary>
            <NoteEditor record={c} busy={busy} run={run} patchCase={patchCase} />
            <button
              className="btn-small"
              disabled={busy === `del-${c.id}`}
              onClick={() =>
                run(`del-${c.id}`, () => deletePromotionCase(c.id), () =>
                  setCases((prev) => prev.filter((x) => x.id !== c.id))
                )
              }
            >
              Delete case
            </button>
          </details>
        </div>
      )}
    </article>
  );
}

function NoteEditor({
  record,
  busy,
  run,
  patchCase
}: {
  record: CaseRecord;
  busy: string | null;
  run: <T>(key: string, fn: () => Promise<T>, after?: (r: T) => void) => Promise<void>;
  patchCase: (id: string, next: Partial<CaseRecord>) => void;
}) {
  const [value, setValue] = useState(record.notes);
  return (
    <>
      <textarea className="form-input" rows={2} value={value} onChange={(e) => setValue(e.target.value)} />
      <button
        className="btn-small"
        disabled={busy === `note-${record.id}`}
        onClick={() =>
          run(`note-${record.id}`, () => updateCaseNotes(record.id, value), () =>
            patchCase(record.id, { notes: value })
          )
        }
      >
        Save note
      </button>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* The ranking history document                                         */
/* ------------------------------------------------------------------ */

function RankingHistory({ cases }: { cases: CaseRecord[] }) {
  const byCadet = useMemo(() => {
    const map = new Map<string, { name: string; flight: string | null; rank: string | null; cases: CaseRecord[] }>();
    for (const c of cases) {
      const entry = map.get(c.rosterEntryId) ?? {
        name: c.cadetName,
        flight: c.cadetFlight,
        rank: c.cadetRank,
        cases: []
      };
      entry.cases.push(c);
      map.set(c.rosterEntryId, entry);
    }
    for (const entry of map.values()) {
      entry.cases.sort((a, b) => a.targetRank - b.targetRank || a.attemptNumber - b.attemptNumber);
    }
    return [...map.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name));
  }, [cases]);

  return (
    <section className="dash-card dash-card--full">
      <header className="dash-card__header">
        <h2>Cadet ranking history ({byCadet.length} cadets)</h2>
      </header>
      <p className="content-block__empty">
        Every rank a cadet has been put up for, how many attempts each took, and what the score was. This is the
        record the Personnel Officer keeps; the per-cadet page has the rest of the file.
      </p>

      {byCadet.length === 0 ? (
        <p className="content-block__empty">No promotion cases have been opened yet.</p>
      ) : (
        <div className="trk-history">
          {byCadet.map(([rosterEntryId, entry]) => (
            <article className="trk-hist" key={rosterEntryId}>
              <h3 className="trk-hist__name">
                <Link href={`/dashboard/cadets/${rosterEntryId}`}>{entry.name}</Link>
                <span className="info-card__meta">
                  {" "}
                  {entry.rank ?? "no rank"}
                  {entry.flight ? ` · ${entry.flight} Flight` : ""}
                </span>
              </h3>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Rank tested for</th>
                    <th>Attempt</th>
                    <th>Date</th>
                    <th>Score</th>
                    <th>Graded by</th>
                    <th>Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {entry.cases.map((c) => {
                    const info = RANK_NAMES[c.targetRank];
                    const pct = scorePercent(c.score, c.totalPoints);
                    return (
                      <tr key={c.id}>
                        <td>{info ? `${info.payGrade} · ${info.name}` : c.targetRank}</td>
                        <td>#{c.attemptNumber}</td>
                        <td>{c.testTakenOn ? new Date(`${c.testTakenOn}T00:00:00`).toLocaleDateString() : "—"}</td>
                        <td>
                          {c.score !== null && c.totalPoints !== null
                            ? `${c.score} / ${c.totalPoints}${pct !== null ? ` (${pct}%)` : ""}`
                            : "—"}
                        </td>
                        <td>{gradingDeptName(c.gradingDept)}</td>
                        <td>
                          <span className={`trk-pill trk-pill--${c.stage}`}>{STAGE_INFO[c.stage].label}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
