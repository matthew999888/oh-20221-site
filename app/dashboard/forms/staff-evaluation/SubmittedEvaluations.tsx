"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { deleteEvaluation, sendEvaluation } from "./_actions";
import { CRITERIA, SCALE } from "./evaluation-criteria";

export type RosterCadet = { id: string; name: string; flight: string | null; rank: string | null };

export type Evaluation = {
  id: string;
  evaluatorName: string;
  cadetName: string;
  cadetRank: string | null;
  cadetFlight: string | null;
  rosterEntryId: string | null;
  flightEvaluationCadetId: string | null;
  evalDate: string;
  readiness: string | null;
  totalScore: number;
  ratings: unknown;
  comments: unknown;
  sentToPersonnelAt: string | null;
  manageable: boolean;
};

export type LegacyEvaluation = {
  id: string;
  flight: string;
  date: string;
  evaluator?: string;
  sent: boolean;
  note: string | null;
  cadets: { id: string; name: string; ready: boolean; note: string | null; reasons: string[] }[];
};

function dateLabel(value: string) {
  return new Date(value.slice(0, 10) + "T00:00:00").toLocaleDateString(undefined, {
    month: "short", day: "numeric", year: "numeric"
  });
}

function savedFields(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function EvaluationRow({ evaluation, roster, canSend, canDeleteSent, selected }: {
  evaluation: Evaluation;
  roster: RosterCadet[];
  canSend: boolean;
  canDeleteSent: boolean;
  selected: boolean;
}) {
  const router = useRouter();
  const [rosterId, setRosterId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [canLinkExisting, setCanLinkExisting] = useState(false);
  const [sent, setSent] = useState(false);
  const [removed, setRemoved] = useState(false);
  const ratings = savedFields(evaluation.ratings);
  const comments = savedFields(evaluation.comments);
  const isSent = sent || Boolean(evaluation.sentToPersonnelAt);
  const waitingForMatch = isSent && !sent && !evaluation.flightEvaluationCadetId;
  const canLink = canSend && evaluation.manageable && (!isSent || (canDeleteSent && waitingForMatch));
  const canDelete = isSent ? canDeleteSent : evaluation.manageable;
  const hasActiveMatch = roster.some((cadet) => cadet.id === evaluation.rosterEntryId);
  const needsRosterMatch = canLink && !hasActiveMatch;

  async function send(linkExisting = false) {
    setBusy(true);
    setError("");
    try {
      const result = await sendEvaluation(evaluation.id, rosterId || undefined, linkExisting);
      setCanLinkExisting(Boolean(result.canLinkExisting));
      if (result.error) setError(result.error);
      if (result.sent) {
        setSent(true);
        router.refresh();
      }
    } catch {
      setError("Could not send this evaluation. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const confirmation = isSent
      ? `Delete the evaluation for ${evaluation.cadetName}? Any linked promotion case will stay in the tracker.`
      : `Remove the unsent evaluation for ${evaluation.cadetName}?`;
    if (!window.confirm(confirmation)) return;
    setBusy(true);
    setError("");
    try {
      const result = await deleteEvaluation(evaluation.id);
      if (result.error) setError(result.error);
      if (result.removed) setRemoved(true);
      router.refresh();
    } catch {
      setError("Could not remove this evaluation. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (removed) return null;

  return (
    <details className="staff-evaluation-record" id={`evaluation-${evaluation.id}`} open={selected || undefined}>
      <summary>
        <strong>{evaluation.cadetName}</strong> · {dateLabel(evaluation.evalDate)} ·{" "}
        {waitingForMatch ? "Sent · awaiting roster match" : isSent ? "Sent to Personnel" : "Unsent"}
      </summary>
      <div className="staff-evaluation-record__body">
        <p>
          {evaluation.cadetRank && <>{evaluation.cadetRank} · </>}
          {evaluation.cadetFlight && <>{evaluation.cadetFlight} · </>}
          Evaluator: {evaluation.evaluatorName}
        </p>
        <p>
          {evaluation.readiness === "ready" ? "Ready for promotion" :
            evaluation.readiness === "not-ready" ? "Not ready for promotion" : "Readiness not recorded"} ·{" "}
          <strong>{evaluation.totalScore} / 50</strong>
        </p>
        <dl className="staff-evaluation-record__ratings">
          {CRITERIA.map((criterion) => {
            const rating = SCALE.find((option) => option.value === ratings[criterion.id]);
            const note = comments[criterion.id];
            return (
              <div key={criterion.id}>
                <dt>{criterion.label}</dt>
                <dd>{rating ? `${rating.label} (${rating.value})` : "Not rated"}</dd>
                {typeof note === "string" && note.trim() && <dd className="staff-evaluation-note">{note}</dd>}
              </div>
            );
          })}
        </dl>
        {needsRosterMatch && (
          <label className="form-label">
            Confirm the cadet from the roster
            <select className="form-input" value={rosterId} onChange={(event) => {
              setRosterId(event.target.value);
              setCanLinkExisting(false);
              setError("");
            }}>
              <option value="">Select the matching cadet</option>
              {roster.map((cadet) => <option key={cadet.id} value={cadet.id}>{cadet.name}{cadet.flight ? ` · ${cadet.flight}` : ""}</option>)}
            </select>
          </label>
        )}
        {error && <p className="field-error" role="alert">{error}</p>}
        {(canLink || canDelete) && (
          <div className="btn-row">
            {canLink && (
              <button className="btn-small btn-small--primary" disabled={busy || (needsRosterMatch && !rosterId)}
                onClick={() => send(canLinkExisting)}>
                {canLinkExisting ? "Link to existing evaluation" : waitingForMatch ? "Confirm roster match" : "Send to Personnel"}
              </button>
            )}
            {canDelete && (
              <button className="btn-small" disabled={busy} onClick={remove}>
                {isSent ? "Delete evaluation" : "Remove unsent evaluation"}
              </button>
            )}
          </div>
        )}
      </div>
    </details>
  );
}

export default function SubmittedEvaluations({ evaluations, roster, legacy, canSend, canDeleteSent, selected }: {
  evaluations: Evaluation[];
  roster: RosterCadet[];
  legacy: LegacyEvaluation[];
  canSend: boolean;
  canDeleteSent: boolean;
  selected?: string;
}) {
  return (
    <section className="dash-card dash-card--full no-print">
      <header className="dash-card__header"><h2>Submitted Evaluations ({evaluations.length})</h2></header>
      {evaluations.length === 0 && <p className="content-block__empty">No evaluations submitted yet.</p>}
      {evaluations.map((evaluation) => (
        <EvaluationRow key={evaluation.id} evaluation={evaluation} roster={roster}
          canSend={canSend} canDeleteSent={canDeleteSent} selected={selected === evaluation.id} />
      ))}
      {legacy.length > 0 && (
        <details className="staff-evaluation-record">
          <summary><strong>Archived Flight Evaluations ({legacy.length})</strong></summary>
          <div className="staff-evaluation-record__body">
            {legacy.map((evaluation) => (
              <details className="staff-evaluation-record" key={evaluation.id}>
                <summary>{evaluation.flight} · {dateLabel(evaluation.date)} · {evaluation.sent ? "Sent to Personnel" : "Unsent"}</summary>
                <div className="staff-evaluation-record__body">
                  {evaluation.evaluator && <p>Evaluator: {evaluation.evaluator}</p>}
                  {evaluation.note && <p className="staff-evaluation-note">{evaluation.note}</p>}
                  {evaluation.cadets.map((cadet) => (
                    <div key={cadet.id}>
                      <p><strong>{cadet.name}</strong> · {cadet.ready ? "Ready for promotion" : "Not ready"}</p>
                      {cadet.reasons.length > 0 && <p>{cadet.reasons.join(", ")}</p>}
                      {cadet.note && <p className="staff-evaluation-note">{cadet.note}</p>}
                    </div>
                  ))}
                </div>
              </details>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
