"use client";

import { useEffect, useMemo, useState } from "react";
import { PROMOTION_REASON_GROUPS, getPromotionReason } from "@/lib/promotion-reasons";
import {
  createFlightEvaluation,
  updateFlightEvaluation,
  sendToPersonnel,
  deleteFlightEvaluation,
  type FlightEvalCadetInput
} from "./_actions";

export type RosterCadet = {
  id: string;
  name: string;
  flight: string | null;
  rank: string | null;
  grade: number | null;
};

export type EvaluationRecord = {
  id: string;
  flight: string;
  evaluatedOn: string;
  instructorNote: string;
  sentToPersonnelAt: string | null;
  submittedByName: string | null;
  cadets: {
    rosterEntryId: string;
    name: string;
    rank: string | null;
    readyForPromotion: boolean;
    reasons: string[];
    note: string;
  }[];
};

type DraftCadet = { readyForPromotion: boolean; reasons: string[]; note: string };

const today = () => new Date().toISOString().slice(0, 10);

export default function FlightEvaluationClient({
  initialEvaluations,
  roster,
  flights,
  editable
}: {
  initialEvaluations: EvaluationRecord[];
  roster: RosterCadet[];
  flights: string[];
  editable: boolean;
}) {
  const [evaluations, setEvaluations] = useState(initialEvaluations);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Which single thing the next print job should contain. The print
  // stylesheet reveals every .print-sheet on the page, so with a list of
  // records on screen the class has to be applied to exactly one of them
  // at a time — otherwise "Print" on one evaluation quietly prints all
  // of them.
  const [printTarget, setPrintTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!printTarget) return;
    // One frame so React has committed the class before the print
    // dialog snapshots the document.
    const id = requestAnimationFrame(() => {
      window.print();
      setPrintTarget(null);
    });
    return () => cancelAnimationFrame(id);
  }, [printTarget]);

  // Draft state
  const [flight, setFlight] = useState(flights[0] ?? "");
  const [evaluatedOn, setEvaluatedOn] = useState(today);
  const [instructorNote, setInstructorNote] = useState("");
  const [draft, setDraft] = useState<Record<string, DraftCadet>>({});

  // A flight is 20-30 cadets, and every cadet marked ready expands into
  // four groups of tick boxes. Without these the commander scrolls past
  // everyone they have already dealt with to reach the next one.
  const [cadetQuery, setCadetQuery] = useState("");
  const [onlyReady, setOnlyReady] = useState(false);
  const [recordFilter, setRecordFilter] = useState<"all" | "draft" | "sent">("all");

  // Cadets in the chosen flight. An empty flight name means "everyone",
  // which is the only sensible reading for a unit that has not split
  // into flights yet.
  const flightRoster = useMemo(
    () => (flight.trim() ? roster.filter((r) => (r.flight ?? "") === flight) : roster),
    [roster, flight]
  );

  const readyCount = flightRoster.filter((r) => draft[r.id]?.readyForPromotion).length;

  // Narrows what is ON SCREEN only. handleSave still walks the full
  // flightRoster, because a form that recorded just the cadets a filter
  // happened to be showing would silently drop the rest of the flight —
  // and recording every cadet is the point of the form.
  const shownRoster = useMemo(() => {
    const q = cadetQuery.trim().toLowerCase();
    return flightRoster.filter((r) => {
      if (q && !r.name.toLowerCase().includes(q)) return false;
      if (onlyReady && !draft[r.id]?.readyForPromotion) return false;
      return true;
    });
  }, [flightRoster, cadetQuery, onlyReady, draft]);

  const visibleRecords = useMemo(() => {
    if (recordFilter === "draft") return evaluations.filter((e) => !e.sentToPersonnelAt);
    if (recordFilter === "sent") return evaluations.filter((e) => e.sentToPersonnelAt);
    return evaluations;
  }, [evaluations, recordFilter]);

  function resetDraft() {
    setFlight(flights[0] ?? "");
    setEvaluatedOn(today());
    setInstructorNote("");
    setDraft({});
    setCadetQuery("");
    setOnlyReady(false);
    setEditingId(null);
    setComposing(false);
    setError(null);
  }

  function startNew() {
    resetDraft();
    setComposing(true);
  }

  function startEdit(rec: EvaluationRecord) {
    setFlight(rec.flight);
    setEvaluatedOn(rec.evaluatedOn);
    setInstructorNote(rec.instructorNote);
    setDraft(
      Object.fromEntries(
        rec.cadets.map((c) => [
          c.rosterEntryId,
          { readyForPromotion: c.readyForPromotion, reasons: c.reasons, note: c.note }
        ])
      )
    );
    setEditingId(rec.id);
    setComposing(true);
    setError(null);
  }

  function cadetDraft(id: string): DraftCadet {
    return draft[id] ?? { readyForPromotion: false, reasons: [], note: "" };
  }

  function patch(id: string, next: Partial<DraftCadet>) {
    setDraft((prev) => ({ ...prev, [id]: { ...cadetDraft(id), ...next } }));
  }

  function toggleReason(id: string, reasonId: string) {
    const cur = cadetDraft(id).reasons;
    patch(id, {
      reasons: cur.includes(reasonId) ? cur.filter((r) => r !== reasonId) : [...cur, reasonId]
    });
  }

  async function handleSave() {
    setBusy(true);
    setError(null);
    try {
      const cadets: FlightEvalCadetInput[] = flightRoster.map((r) => ({
        rosterEntryId: r.id,
        ...cadetDraft(r.id)
      }));
      const payload = { flight, evaluatedOn, instructorNote, cadets };

      if (editingId) {
        await updateFlightEvaluation(editingId, payload);
        setEvaluations((prev) =>
          prev.map((e) =>
            e.id === editingId
              ? {
                  ...e,
                  flight,
                  evaluatedOn,
                  instructorNote,
                  cadets: flightRoster.map((r) => ({
                    rosterEntryId: r.id,
                    name: r.name,
                    rank: r.rank,
                    ...cadetDraft(r.id)
                  }))
                }
              : e
          )
        );
      } else {
        const id = await createFlightEvaluation(payload);
        setEvaluations((prev) => [
          {
            id,
            flight,
            evaluatedOn,
            instructorNote,
            sentToPersonnelAt: null,
            submittedByName: "You",
            cadets: flightRoster.map((r) => ({
              rosterEntryId: r.id,
              name: r.name,
              rank: r.rank,
              ...cadetDraft(r.id)
            }))
          },
          ...prev
        ]);
      }
      resetDraft();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the evaluation.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSend(id: string) {
    setBusy(true);
    setError(null);
    try {
      await sendToPersonnel(id);
      setEvaluations((prev) =>
        prev.map((e) => (e.id === id ? { ...e, sentToPersonnelAt: new Date().toISOString() } : e))
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send the evaluation.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    setBusy(true);
    setError(null);
    try {
      await deleteFlightEvaluation(id);
      setEvaluations((prev) => prev.filter((e) => e.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete the evaluation.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {error && <p className="field-error no-print">{error}</p>}

      {!composing && (
        <div className="print-toolbar no-print" style={{ justifyContent: "flex-start", margin: "0 0 1.5rem" }}>
          {editable && (
            <button className="btn-small btn-small--primary" onClick={startNew}>
              <i className="fa-solid fa-plus" aria-hidden="true" /> New flight evaluation
            </button>
          )}
          <button className="btn-small" onClick={() => setPrintTarget("blank")}>
            <i className="fa-solid fa-print" aria-hidden="true" /> Print blank form
          </button>
        </div>
      )}

      {/* The paper form. Rendered only while printing so it never
          competes with the on-screen form for attention, and carries the
          same reason list the digital form uses — one source, so a
          commander working on paper and one working on screen are being
          asked the same question. */}
      {printTarget === "blank" && <BlankFlightEvaluationForm />}

      {composing && (
        <>
          <section className="dash-card dash-card--full no-print">
            <header className="dash-card__header">
              <h2>{editingId ? "Edit flight evaluation" : "New flight evaluation"}</h2>
            </header>

            <div className="form-row-between">
              <label className="form-label">
                Flight
                <input
                  className="form-input"
                  list="flight-options"
                  value={flight}
                  onChange={(e) => setFlight(e.target.value)}
                  placeholder="e.g. Alpha"
                />
                <datalist id="flight-options">
                  {flights.map((f) => (
                    <option value={f} key={f} />
                  ))}
                </datalist>
              </label>
              <label className="form-label">
                Evaluation date
                <input
                  className="form-input"
                  type="date"
                  value={evaluatedOn}
                  onChange={(e) => setEvaluatedOn(e.target.value)}
                />
              </label>
            </div>

            <p className="content-block__empty">
              {flightRoster.length} cadet{flightRoster.length === 1 ? "" : "s"} in this flight &middot;{" "}
              <strong>{readyCount}</strong> marked ready for promotion
            </p>
          </section>

          <section className="dash-card dash-card--full no-print">
            <header className="dash-card__header">
              <h2>Cadets ready for promotion</h2>
            </header>

            {flightRoster.length > 0 && (
              <div className="fe-filters">
                <label className="form-label fe-filters__search">
                  Find a cadet
                  <input
                    className="form-input"
                    type="search"
                    value={cadetQuery}
                    onChange={(e) => setCadetQuery(e.target.value)}
                    placeholder="Start typing a name…"
                  />
                </label>
                <label className="fe-filters__toggle">
                  <input type="checkbox" checked={onlyReady} onChange={(e) => setOnlyReady(e.target.checked)} />
                  Only cadets marked ready ({readyCount})
                </label>
                {(cadetQuery || onlyReady) && (
                  <button
                    className="btn-small"
                    onClick={() => {
                      setCadetQuery("");
                      setOnlyReady(false);
                    }}
                  >
                    Show all {flightRoster.length}
                  </button>
                )}
              </div>
            )}

            {flightRoster.length === 0 ? (
              <p className="content-block__empty">
                No active cadets are assigned to that flight. Check the flight name, or ask Personnel to update the
                roster.
              </p>
            ) : (
              <ul className="fe-list">
                {shownRoster.length === 0 && (
                  <li className="content-block__empty">
                    No cadet in this flight matches that filter. Everyone still on the form is saved either way.
                  </li>
                )}
                {shownRoster.map((r) => {
                  const d = cadetDraft(r.id);
                  return (
                    <li key={r.id} className={`fe-cadet ${d.readyForPromotion ? "fe-cadet--ready" : ""}`}>
                      <label className="fe-cadet__head">
                        <input
                          type="checkbox"
                          checked={d.readyForPromotion}
                          onChange={(e) => patch(r.id, { readyForPromotion: e.target.checked })}
                        />
                        <span className="fe-cadet__name">{r.name}</span>
                        <span className="fe-cadet__meta">
                          {r.rank ?? "No rank"}
                          {r.grade ? ` · Grade ${r.grade}` : ""}
                        </span>
                      </label>

                      {d.readyForPromotion && (
                        <div className="fe-cadet__body">
                          <p className="fe-cadet__prompt">
                            Tick every behaviour you have actually observed. These are the reasons Personnel and the
                            Superintendent will read.
                          </p>
                          {PROMOTION_REASON_GROUPS.map((g) => (
                            <fieldset className="fe-reasons" key={g.id}>
                              <legend className="fe-reasons__legend">{g.label}</legend>
                              {g.reasons.map((reason) => (
                                <label className="fe-reason" key={reason.id}>
                                  <input
                                    type="checkbox"
                                    checked={d.reasons.includes(reason.id)}
                                    onChange={() => toggleReason(r.id, reason.id)}
                                  />
                                  <span>
                                    <strong>{reason.label}</strong>
                                    <em className="fe-reason__lookfor">{reason.lookFor}</em>
                                  </span>
                                </label>
                              ))}
                            </fieldset>
                          ))}
                          <label className="form-label">
                            Specific example (optional)
                            <textarea
                              className="form-input"
                              rows={2}
                              value={d.note}
                              onChange={(e) => patch(r.id, { note: e.target.value })}
                              placeholder="A concrete thing this cadet did that supports the ticks above."
                            />
                          </label>
                        </div>
                      )}

                      {!d.readyForPromotion && (
                        <label className="form-label fe-cadet__notready">
                          Not ready because (optional)
                          <input
                            className="form-input"
                            value={d.note}
                            onChange={(e) => patch(r.id, { note: e.target.value })}
                            placeholder="What this cadet needs to work on before the next cycle."
                          />
                        </label>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <label className="form-label" style={{ marginTop: "1.5rem" }}>
              Flight instructor comments
              <textarea
                className="form-input"
                rows={3}
                value={instructorNote}
                onChange={(e) => setInstructorNote(e.target.value)}
                placeholder="SASI/ASI endorsement or qualification of the commander's picks."
              />
            </label>

            <div className="print-toolbar no-print" style={{ justifyContent: "flex-start", marginTop: "1rem" }}>
              <button className="btn-small btn-small--primary" onClick={handleSave} disabled={busy}>
                {busy ? "Saving…" : editingId ? "Save changes" : "Save evaluation"}
              </button>
              <button className="btn-small" onClick={resetDraft} disabled={busy}>
                Cancel
              </button>
            </div>
          </section>
        </>
      )}

      <section className="dash-card dash-card--full">
        <header className="dash-card__header">
          <h2>Submitted evaluations ({evaluations.length})</h2>
        </header>

        {evaluations.length > 0 && (
          <div className="fe-filters no-print">
            {(
              [
                ["all", `All (${evaluations.length})`],
                ["draft", `Drafts (${evaluations.filter((e) => !e.sentToPersonnelAt).length})`],
                ["sent", `Sent to Personnel (${evaluations.filter((e) => e.sentToPersonnelAt).length})`]
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                className={`trk-tab ${recordFilter === key ? "trk-tab--active" : ""}`}
                onClick={() => setRecordFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {evaluations.length === 0 ? (
          <p className="content-block__empty">No flight evaluations have been filled out yet.</p>
        ) : (
          <div className="fe-records">
            {visibleRecords.length === 0 && (
              <p className="content-block__empty">Nothing in that group yet.</p>
            )}
            {visibleRecords.map((rec) => {
              const ready = rec.cadets.filter((c) => c.readyForPromotion);
              return (
                <article
                  className={`fe-record ${printTarget === rec.id ? "print-sheet print-flow" : ""}`}
                  key={rec.id}
                >
                  <div className="fe-record__head">
                    <div>
                      <h3 className="fe-record__title">
                        {rec.flight} Flight &middot;{" "}
                        {new Date(`${rec.evaluatedOn}T00:00:00`).toLocaleDateString(undefined, {
                          month: "long",
                          day: "numeric",
                          year: "numeric"
                        })}
                      </h3>
                      <p className="info-card__meta">
                        {rec.submittedByName ? `Submitted by ${rec.submittedByName} · ` : ""}
                        {ready.length} of {rec.cadets.length} marked ready
                      </p>
                    </div>
                    <span className={`fe-badge ${rec.sentToPersonnelAt ? "fe-badge--sent" : "fe-badge--draft"}`}>
                      {rec.sentToPersonnelAt
                        ? `Sent to Personnel ${new Date(rec.sentToPersonnelAt).toLocaleDateString()}`
                        : "Draft"}
                    </span>
                  </div>

                  {ready.length === 0 ? (
                    <p className="content-block__empty">No cadets were put up for promotion on this form.</p>
                  ) : (
                    <ul className="fe-record__cadets">
                      {ready.map((c) => (
                        <li key={c.rosterEntryId}>
                          <strong>{c.name}</strong>
                          {c.rank ? <span className="info-card__meta"> · {c.rank}</span> : null}
                          {c.reasons.length > 0 && (
                            <ul className="fe-record__reasons">
                              {c.reasons.map((rid) => (
                                <li key={rid}>{getPromotionReason(rid)?.label ?? rid}</li>
                              ))}
                            </ul>
                          )}
                          {c.note && <p className="fe-record__note">{c.note}</p>}
                        </li>
                      ))}
                    </ul>
                  )}

                  {rec.instructorNote && (
                    <p className="fe-record__note">
                      <strong>Instructor:</strong> {rec.instructorNote}
                    </p>
                  )}

                  <div className="print-toolbar no-print" style={{ justifyContent: "flex-start", marginTop: "0.75rem" }}>
                    <button className="btn-small" onClick={() => setPrintTarget(rec.id)}>
                      <i className="fa-solid fa-print" aria-hidden="true" /> Print
                    </button>
                    {editable && !rec.sentToPersonnelAt && (
                      <>
                        <button className="btn-small" onClick={() => startEdit(rec)} disabled={busy}>
                          Edit
                        </button>
                        <button
                          className="btn-small btn-small--primary"
                          onClick={() => handleSend(rec.id)}
                          disabled={busy}
                        >
                          Send to Personnel
                        </button>
                        <button className="btn-small" onClick={() => handleDelete(rec.id)} disabled={busy}>
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}

/**
 * The blank paper Flight Evaluation Form, for commanders filling one out
 * by hand. It prints the full "examples of what to look for" list next
 * to each tick box, because on paper there is no hover, no tooltip, and
 * no second chance to explain what the criterion means.
 */
function BlankFlightEvaluationForm() {
  const rows = Array.from({ length: 14 });

  return (
    <div className="print-sheet print-flow">
      <div className="print-sheet__header">
        <h1>Flight Evaluation Form</h1>
        <p>
          Logan High School AFJROTC OH-20221 &middot; Step 1 of the promotion process &middot; Return completed form
          to the Personnel Officer
        </p>
      </div>

      <div className="ptest__cadet">
        <p>
          <span className="ptest__blank" /> <br />
          Flight
        </p>
        <p>
          <span className="ptest__blank ptest__blank--wide" /> <br />
          Flight commander
        </p>
        <p>
          <span className="ptest__blank" /> <br />
          Date
        </p>
      </div>

      <p className="ptest__instructions">
        <strong>Instructions.</strong> List every cadet in your flight, including cadets you are not putting up.
        Mark <strong>R</strong> for ready or <strong>N</strong> for not ready. For each cadet marked ready, write the
        numbers of the reasons below that you have actually observed, and add one concrete example. Judge each cadet
        against the criteria, not against the other cadets in the flight.
      </p>

      <section className="fe-blank__reasons">
        <h2 className="fe-blank__h2">Reasons for promotion — what to look for</h2>
        {PROMOTION_REASON_GROUPS.map((g, gi) => (
          <div className="fe-blank__group" key={g.id}>
            <h3 className="fe-blank__grouph">{g.label}</h3>
            <ol className="fe-blank__list">
              {g.reasons.map((r, ri) => (
                <li key={r.id}>
                  <strong>
                    {gi + 1}.{ri + 1} {r.label}
                  </strong>{" "}
                  — {r.lookFor}
                </li>
              ))}
            </ol>
          </div>
        ))}
      </section>

      <table className="ptest__sheet fe-blank__table">
        <thead>
          <tr>
            <th style={{ width: "38%" }}>Cadet (last, first)</th>
            <th style={{ width: "10%" }}>Rank</th>
            <th style={{ width: "8%" }}>R / N</th>
            <th style={{ width: "18%" }}>Reason numbers</th>
            <th>Example / what to work on</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((_, i) => (
            <tr key={i} className="fe-blank__row">
              <td />
              <td />
              <td />
              <td />
              <td />
            </tr>
          ))}
        </tbody>
      </table>

      <div className="ptest__grader">
        <p>
          <span className="ptest__blank ptest__blank--wide" /> <br />
          Flight instructor comments
        </p>
        <p>
          <span className="ptest__blank" /> <br />
          Flight commander signature
        </p>
        <p>
          <span className="ptest__blank" /> <br />
          Received by Personnel (date)
        </p>
      </div>
    </div>
  );
}
