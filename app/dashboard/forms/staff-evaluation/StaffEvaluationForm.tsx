"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { submitEvaluation } from "./_actions";
import SubmittedEvaluations, { type Evaluation, type LegacyEvaluation, type RosterCadet } from "./SubmittedEvaluations";

import { CRITERIA, SCALE } from "./evaluation-criteria";

export default function StaffEvaluationForm({ evaluations, roster, legacy, canSend, canDeleteSent, selected }: {
  evaluations: Evaluation[];
  roster: RosterCadet[];
  legacy: LegacyEvaluation[];
  canSend: boolean;
  canDeleteSent: boolean;
  selected?: string;
}) {
  const router = useRouter();
  const [rosterId, setRosterId] = useState("");
  const selectedCadet = roster.find((cadet) => cadet.id === rosterId);
  const [name, setName] = useState("");
  const [rank, setRank] = useState("");
  const [flight, setFlight] = useState("");
  const [date, setDate] = useState(() => new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(new Date()));
  const [readiness, setReadiness] = useState<"ready" | "not-ready" | "">("");
  const [ratings, setRatings] = useState<Record<string, number | null>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [error, setError] = useState<string>();

  const total = useMemo(
    () => CRITERIA.reduce((sum, c) => sum + (ratings[c.id] ?? 0), 0),
    [ratings]
  );
  const ratedCount = CRITERIA.filter((c) => ratings[c.id] != null).length;

  function setRating(id: string, value: number) {
    setRatings((prev) => ({ ...prev, [id]: prev[id] === value ? null : value }));
  }

  async function handleSubmit() {
    setSaving(true);
    setSavedMsg(false);
    setError(undefined);
    try {
      const saved = await submitEvaluation({
        rosterEntryId: rosterId || undefined,
        cadetName: name,
        cadetRank: rank,
        cadetFlight: flight,
        evalDate: date,
        readiness,
        ratings,
        comments
      });
      if (saved.error) {
        setError(saved.error);
        return;
      }
      setRosterId("");
      setName("");
      setRank("");
      setFlight("");
      setReadiness("");
      setRatings({});
      setComments({});
      setSavedMsg(true);
      router.refresh();
    } catch {
      setError("The evaluation could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="dash-page">
      <h1 className="dash-page__title">Staff Cadet Evaluation</h1>
      <p className="dash-page__subtitle">
        Complete the evaluation and select <strong>Submit</strong> to send it to Personnel.
      </p>

      <div className="print-sheet">
        <div className="print-sheet__header">
          <h1>STAFF CADET EVALUATION</h1>
        </div>

        <div className="print-row">
          <div className="print-field">
            <label htmlFor="evaluation-cadet">{canSend ? "Cadet from roster" : "Name"}</label>
            {canSend ? (
              <select id="evaluation-cadet" className="staff-evaluation-roster" value={rosterId} onChange={(e) => setRosterId(e.target.value)}>
                <option value="">Select a cadet</option>
                {roster.map((cadet) => <option key={cadet.id} value={cadet.id}>{cadet.name}{cadet.flight ? ` · ${cadet.flight}` : ""}</option>)}
              </select>
            ) : <input id="evaluation-cadet" value={name} onChange={(e) => setName(e.target.value)} />}
          </div>
          <div className="print-field">
            <label htmlFor="evaluation-rank">Rank</label>
            <input id="evaluation-rank" value={canSend ? selectedCadet?.rank ?? "" : rank} readOnly={canSend} onChange={(e) => setRank(e.target.value)} />
          </div>
          <div className="print-field">
            <label htmlFor="evaluation-flight">Flight</label>
            <input id="evaluation-flight" value={canSend ? selectedCadet?.flight ?? "" : flight} readOnly={canSend} onChange={(e) => setFlight(e.target.value)} />
          </div>
        </div>
        <div className="print-field" style={{ maxWidth: "220px" }}>
          <label htmlFor="evaluation-date">Date</label>
          <input id="evaluation-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>

        <div style={{ display: "flex", gap: "2rem", margin: "1rem 0 1.5rem" }}>
          <label style={{ display: "flex", gap: "0.4rem", alignItems: "center", cursor: "pointer" }}>
            <input type="checkbox" checked={readiness === "ready"} onChange={() => setReadiness((r) => (r === "ready" ? "" : "ready"))} />
            Ready for promotion.
          </label>
          <label style={{ display: "flex", gap: "0.4rem", alignItems: "center", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={readiness === "not-ready"}
              onChange={() => setReadiness((r) => (r === "not-ready" ? "" : "not-ready"))}
            />
            Not ready for promotion.
          </label>
        </div>

        <table className="eval-table">
          <thead>
            <tr>
              <th></th>
              {SCALE.map((s) => (
                <th key={s.value} className="eval-table__scale">
                  {s.label}
                  <br />({s.value})
                </th>
              ))}
              <th className="eval-table__comment">Comments (required for ratings of Poor or Outstanding)</th>
            </tr>
          </thead>
          <tbody>
            {CRITERIA.map((c) => (
              <tr key={c.id}>
                <td>
                  <strong>{c.label.toUpperCase()}:</strong> {c.description}
                </td>
                {SCALE.map((s) => (
                  <td key={s.value} className="eval-table__scale">
                    <label>
                      <input
                        type="radio"
                        aria-label={`${c.label}: ${s.label}`}
                        name={`rating-${c.id}`}
                        checked={ratings[c.id] === s.value}
                        onChange={() => setRating(c.id, s.value)}
                      />
                    </label>
                  </td>
                ))}
                <td className="eval-table__comment">
                  <textarea
                    aria-label={`Comments on ${c.label}`}
                    rows={2}
                    value={comments[c.id] ?? ""}
                    onChange={(e) => setComments((prev) => ({ ...prev, [c.id]: e.target.value }))}
                  />
                </td>
              </tr>
            ))}
            <tr>
              <td>
                <strong>OVERALL RATING</strong>
                <br />
                TOTAL SCORE = {total}
                <br />
                (Add scores for all areas)
              </td>
              <td colSpan={SCALE.length + 1} style={{ textAlign: "center" }}>
                {ratedCount}/{CRITERIA.length} categories rated
              </td>
            </tr>
          </tbody>
        </table>

        <div className="print-signature-row">
          <div>Printed Name and Rank of Evaluator</div>
          <div>Signature of Ratee</div>
        </div>
        <div className="print-signature-row">
          <div>Signature of Evaluator</div>
          <div>Signature of SASI</div>
        </div>
      </div>

      <div className="print-toolbar no-print" style={{ alignItems: "center", flexWrap: "wrap" }}>
        <button className="btn-small btn-small--primary" onClick={handleSubmit} disabled={saving}>
          <i className="fa-solid fa-floppy-disk" /> {saving ? "Submitting…" : "Submit"}
        </button>
        <button className="btn-small" onClick={() => window.print()}>
          <i className="fa-solid fa-print" /> Print
        </button>
        {savedMsg && (
          <span role="status" style={{ color: "var(--purple-300)", fontSize: "0.85rem" }}>
            <i className="fa-solid fa-circle-check" /> Sent to Personnel
          </span>
        )}
      </div>
      {error && <p className="field-error no-print" role="alert">{error}</p>}
      <SubmittedEvaluations evaluations={evaluations} roster={roster} legacy={legacy} canSend={canSend}
        canDeleteSent={canDeleteSent} selected={selected} />
    </div>
  );
}
