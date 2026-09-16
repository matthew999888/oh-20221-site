"use client";

import { useEffect, useState } from "react";
import { generateFormPdf, type PdfLine } from "@/lib/pdf-generator";
import {
  createEventSheet,
  updateEventSheet,
  deleteEventSheet,
  createEventFromSheet,
  type EventSheetInput
} from "./_actions";

export type TimelineRow = { time: string; activity: string; responsible: string };

export type EventSheetRecord = EventSheetInput & {
  id: string;
  eventId: string | null;
  preparedByName: string | null;
  preparedOn: string;
};

const EMPTY: EventSheetInput = {
  title: "",
  eventDate: new Date().toISOString().slice(0, 10),
  startTime: "",
  endTime: "",
  location: "",
  uniform: "",
  oic: "",
  ncoic: "",
  purpose: "",
  personnelRequired: "",
  equipment: "",
  transportation: "",
  timeline: [{ time: "", activity: "", responsible: "" }],
  safety: "",
  budget: "",
  pocName: "",
  pocPhone: "",
  pocEmail: "",
  approvedBy: "",
  approvedOn: ""
};

function fmtDate(iso: string) {
  if (!iso) return "—";
  return new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric"
  });
}

/**
 * ⚠️ ASSUMPTION: the unit's paper event sheet was not supplied, so the
 * field set below is the standard AFJROTC activity-planning set — what,
 * when, where, uniform, who is in charge, why, who and what is needed,
 * how everyone gets there, the sequence of events, safety, money, a
 * point of contact, and a signature block. Every field is optional
 * except the title and date, so a sheet that does not match the paper
 * form exactly still fills out cleanly. Send me the paper version and
 * this becomes a field-for-field match.
 */
export default function EventSheetsClient({
  initialSheets,
  editable
}: {
  initialSheets: EventSheetRecord[];
  editable: boolean;
}) {
  const [sheets, setSheets] = useState(initialSheets);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [form, setForm] = useState<EventSheetInput>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Same one-at-a-time print discipline as the flight evaluation list:
  // the print stylesheet reveals every .print-sheet on the page.
  const [printTarget, setPrintTarget] = useState<string | null>(null);
  useEffect(() => {
    if (!printTarget) return;
    const id = requestAnimationFrame(() => {
      window.print();
      setPrintTarget(null);
    });
    return () => cancelAnimationFrame(id);
  }, [printTarget]);

  function set<K extends keyof EventSheetInput>(key: K, value: EventSheetInput[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function setRow(index: number, patch: Partial<TimelineRow>) {
    setForm((prev) => {
      const timeline = prev.timeline.map((r, i) => (i === index ? { ...r, ...patch } : r));
      // Keep exactly one spare row at the bottom so the sequence can grow
      // without an "add row" click for every single line.
      const last = timeline[timeline.length - 1];
      if (last.time || last.activity || last.responsible) {
        timeline.push({ time: "", activity: "", responsible: "" });
      }
      return { ...prev, timeline };
    });
  }

  function removeRow(index: number) {
    setForm((prev) => {
      const timeline = prev.timeline.filter((_, i) => i !== index);
      return { ...prev, timeline: timeline.length ? timeline : [{ time: "", activity: "", responsible: "" }] };
    });
  }

  function startNew() {
    setForm(EMPTY);
    setEditingId(null);
    setComposing(true);
    setError(null);
  }

  function startEdit(s: EventSheetRecord) {
    const { id, eventId, preparedByName, preparedOn, ...rest } = s;
    void id;
    void eventId;
    void preparedByName;
    void preparedOn;
    setForm({
      ...rest,
      timeline: rest.timeline.length ? [...rest.timeline, { time: "", activity: "", responsible: "" }] : EMPTY.timeline
    });
    setEditingId(s.id);
    setComposing(true);
    setError(null);
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      if (editingId) {
        await updateEventSheet(editingId, form);
        setSheets((prev) =>
          prev.map((s) =>
            s.id === editingId ? { ...s, ...form, timeline: form.timeline.filter(rowHasContent) } : s
          )
        );
      } else {
        const id = await createEventSheet(form);
        setSheets((prev) => [
          {
            ...form,
            timeline: form.timeline.filter(rowHasContent),
            id,
            eventId: null,
            preparedByName: "You",
            preparedOn: new Date().toISOString().slice(0, 10)
          },
          ...prev
        ]);
      }
      setComposing(false);
      setEditingId(null);
      setForm(EMPTY);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the sheet.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    setError(null);
    try {
      await deleteEventSheet(id);
      setSheets((prev) => prev.filter((s) => s.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete the sheet.");
    } finally {
      setBusy(false);
    }
  }

  async function toTracker(sheet: EventSheetRecord) {
    setBusy(true);
    setError(null);
    try {
      const eventId = await createEventFromSheet(sheet.id, 0);
      setSheets((prev) => prev.map((s) => (s.id === sheet.id ? { ...s, eventId } : s)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the tracker event.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {error && <p className="field-error no-print">{error}</p>}

      {editable && !composing && (
        <div className="print-toolbar no-print" style={{ justifyContent: "flex-start", margin: "0 0 1.5rem" }}>
          <button className="btn-small btn-small--primary" onClick={startNew}>
            <i className="fa-solid fa-plus" aria-hidden="true" /> New event sheet
          </button>
        </div>
      )}

      {composing && (
        <section className="dash-card dash-card--full no-print">
          <header className="dash-card__header">
            <h2>{editingId ? "Edit event sheet" : "New event sheet"}</h2>
          </header>

          <fieldset className="es-group">
            <legend className="es-group__legend">The event</legend>
            <label className="form-label">
              Event title
              <input className="form-input" value={form.title} onChange={(e) => set("title", e.target.value)} />
            </label>
            <div className="es-row es-row--3">
              <label className="form-label">
                Date
                <input
                  className="form-input"
                  type="date"
                  value={form.eventDate}
                  onChange={(e) => set("eventDate", e.target.value)}
                />
              </label>
              <label className="form-label">
                Start time
                <input
                  className="form-input"
                  type="time"
                  value={form.startTime}
                  onChange={(e) => set("startTime", e.target.value)}
                />
              </label>
              <label className="form-label">
                End time
                <input
                  className="form-input"
                  type="time"
                  value={form.endTime}
                  onChange={(e) => set("endTime", e.target.value)}
                />
              </label>
            </div>
            <div className="es-row">
              <label className="form-label">
                Location
                <input
                  className="form-input"
                  value={form.location}
                  onChange={(e) => set("location", e.target.value)}
                />
              </label>
              <label className="form-label">
                Uniform
                <input
                  className="form-input"
                  value={form.uniform}
                  onChange={(e) => set("uniform", e.target.value)}
                  placeholder="e.g. Service dress, PT gear, civilian"
                />
              </label>
            </div>
          </fieldset>

          <fieldset className="es-group">
            <legend className="es-group__legend">Who is in charge</legend>
            <div className="es-row">
              <label className="form-label">
                OIC (officer in charge)
                <input className="form-input" value={form.oic} onChange={(e) => set("oic", e.target.value)} />
              </label>
              <label className="form-label">
                NCOIC
                <input className="form-input" value={form.ncoic} onChange={(e) => set("ncoic", e.target.value)} />
              </label>
            </div>
          </fieldset>

          <fieldset className="es-group">
            <legend className="es-group__legend">Plan</legend>
            <label className="form-label">
              Purpose
              <textarea
                className="form-input"
                rows={2}
                value={form.purpose}
                onChange={(e) => set("purpose", e.target.value)}
                placeholder="Why the unit is doing this."
              />
            </label>
            <label className="form-label">
              Personnel required
              <textarea
                className="form-input"
                rows={2}
                value={form.personnelRequired}
                onChange={(e) => set("personnelRequired", e.target.value)}
                placeholder="How many cadets, which flights or teams, any specific staff."
              />
            </label>
            <label className="form-label">
              Equipment &amp; supplies
              <textarea
                className="form-input"
                rows={2}
                value={form.equipment}
                onChange={(e) => set("equipment", e.target.value)}
              />
            </label>
            <label className="form-label">
              Transportation
              <textarea
                className="form-input"
                rows={2}
                value={form.transportation}
                onChange={(e) => set("transportation", e.target.value)}
              />
            </label>
          </fieldset>

          <fieldset className="es-group">
            <legend className="es-group__legend">Sequence of events</legend>
            <table className="es-timeline">
              <thead>
                <tr>
                  <th style={{ width: "7rem" }}>Time</th>
                  <th>Activity</th>
                  <th style={{ width: "12rem" }}>Responsible</th>
                  <th style={{ width: "3rem" }} />
                </tr>
              </thead>
              <tbody>
                {form.timeline.map((row, i) => (
                  <tr key={i}>
                    <td>
                      <input
                        className="form-input"
                        value={row.time}
                        onChange={(e) => setRow(i, { time: e.target.value })}
                        placeholder="0800"
                      />
                    </td>
                    <td>
                      <input
                        className="form-input"
                        value={row.activity}
                        onChange={(e) => setRow(i, { activity: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        className="form-input"
                        value={row.responsible}
                        onChange={(e) => setRow(i, { responsible: e.target.value })}
                      />
                    </td>
                    <td>
                      {form.timeline.length > 1 && (
                        <button
                          className="icon-btn icon-btn--danger"
                          onClick={() => removeRow(i)}
                          aria-label={`Remove row ${i + 1}`}
                          type="button"
                        >
                          <i className="fa-solid fa-xmark" aria-hidden="true" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </fieldset>

          <fieldset className="es-group">
            <legend className="es-group__legend">Safety, cost, and contact</legend>
            <label className="form-label">
              Safety / risk considerations
              <textarea
                className="form-input"
                rows={2}
                value={form.safety}
                onChange={(e) => set("safety", e.target.value)}
              />
            </label>
            <label className="form-label">
              Budget / cost
              <input className="form-input" value={form.budget} onChange={(e) => set("budget", e.target.value)} />
            </label>
            <div className="es-row es-row--3">
              <label className="form-label">
                Point of contact
                <input className="form-input" value={form.pocName} onChange={(e) => set("pocName", e.target.value)} />
              </label>
              <label className="form-label">
                Phone
                <input
                  className="form-input"
                  value={form.pocPhone}
                  onChange={(e) => set("pocPhone", e.target.value)}
                />
              </label>
              <label className="form-label">
                Email
                <input
                  className="form-input"
                  value={form.pocEmail}
                  onChange={(e) => set("pocEmail", e.target.value)}
                />
              </label>
            </div>
          </fieldset>

          <fieldset className="es-group">
            <legend className="es-group__legend">Approval</legend>
            <div className="es-row">
              <label className="form-label">
                Approved by
                <input
                  className="form-input"
                  value={form.approvedBy}
                  onChange={(e) => set("approvedBy", e.target.value)}
                  placeholder="SASI / ASI / Corps Commander"
                />
              </label>
              <label className="form-label">
                Approved on
                <input
                  className="form-input"
                  type="date"
                  value={form.approvedOn}
                  onChange={(e) => set("approvedOn", e.target.value)}
                />
              </label>
            </div>
          </fieldset>

          <div style={{ display: "flex", gap: "0.75rem", marginTop: "1rem" }}>
            <button className="btn-small btn-small--primary" onClick={save} disabled={busy || !form.title.trim()}>
              {busy ? "Saving…" : editingId ? "Save changes" : "Save sheet"}
            </button>
            <button className="btn-small" onClick={() => setComposing(false)} disabled={busy}>
              Cancel
            </button>
          </div>
        </section>
      )}

      <section className="dash-card dash-card--full no-print">
        <header className="dash-card__header">
          <h2>Event sheets ({sheets.length})</h2>
        </header>
        {sheets.length === 0 && <p className="content-block__empty">No event sheets yet.</p>}
      </section>

      {sheets.map((s) => (
        <article key={s.id} className={`es-sheet ${printTarget === s.id ? "print-sheet print-flow" : ""}`}>
          <SheetView sheet={s} />

          <div className="print-toolbar no-print" style={{ justifyContent: "flex-start", marginTop: "0.75rem" }}>
            <button className="btn-small" onClick={() => setPrintTarget(s.id)}>
              <i className="fa-solid fa-print" aria-hidden="true" /> Print
            </button>
            <button className="btn-small btn-small--primary" onClick={() => downloadPdf(s)}>
              <i className="fa-solid fa-file-pdf" aria-hidden="true" /> Save as PDF
            </button>
            {editable && (
              <>
                <button className="btn-small" onClick={() => startEdit(s)} disabled={busy}>
                  Edit
                </button>
                {s.eventId ? (
                  <span className="info-card__meta">In the hours tracker</span>
                ) : (
                  <button className="btn-small" onClick={() => toTracker(s)} disabled={busy}>
                    Add to hours tracker
                  </button>
                )}
                <button className="btn-small" onClick={() => remove(s.id)} disabled={busy}>
                  Delete
                </button>
              </>
            )}
          </div>
        </article>
      ))}
    </>
  );
}

function rowHasContent(r: TimelineRow) {
  return Boolean(r.time.trim() || r.activity.trim() || r.responsible.trim());
}

/* The sheet as it reads on paper. Same markup on screen and in print, so
   what the OIC approves on screen is what comes out of the printer. */
function SheetView({ sheet }: { sheet: EventSheetRecord }) {
  const timeRange = [sheet.startTime, sheet.endTime].filter(Boolean).join(" – ");

  return (
    <>
      <div className="print-sheet__header">
        <h1>{sheet.title}</h1>
        <p>Logan High School AFJROTC OH-20221 &middot; Event Sheet</p>
      </div>

      <dl className="es-facts">
        <Fact label="Date" value={fmtDate(sheet.eventDate)} />
        <Fact label="Time" value={timeRange || "—"} />
        <Fact label="Location" value={sheet.location} />
        <Fact label="Uniform" value={sheet.uniform} />
        <Fact label="OIC" value={sheet.oic} />
        <Fact label="NCOIC" value={sheet.ncoic} />
      </dl>

      <Block label="Purpose" value={sheet.purpose} />
      <Block label="Personnel required" value={sheet.personnelRequired} />
      <Block label="Equipment & supplies" value={sheet.equipment} />
      <Block label="Transportation" value={sheet.transportation} />

      {sheet.timeline.length > 0 && (
        <section className="es-block">
          <h2 className="es-block__label">Sequence of events</h2>
          <table className="ptest__sheet">
            <thead>
              <tr>
                <th style={{ width: "6rem" }}>Time</th>
                <th>Activity</th>
                <th style={{ width: "12rem" }}>Responsible</th>
              </tr>
            </thead>
            <tbody>
              {sheet.timeline.map((r, i) => (
                <tr key={i}>
                  <td>{r.time || "—"}</td>
                  <td>{r.activity || "—"}</td>
                  <td>{r.responsible || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <Block label="Safety / risk" value={sheet.safety} />
      <Block label="Budget" value={sheet.budget} />

      {(sheet.pocName || sheet.pocPhone || sheet.pocEmail) && (
        <Block
          label="Point of contact"
          value={[sheet.pocName, sheet.pocPhone, sheet.pocEmail].filter(Boolean).join(" · ")}
        />
      )}

      <div className="ptest__grader">
        <p>
          {sheet.preparedByName ? <strong>{sheet.preparedByName}</strong> : <span className="ptest__blank" />}
          <br />
          Prepared by{sheet.preparedOn ? ` · ${fmtDate(sheet.preparedOn)}` : ""}
        </p>
        <p>
          {sheet.approvedBy ? <strong>{sheet.approvedBy}</strong> : <span className="ptest__blank" />}
          <br />
          Approved by{sheet.approvedOn ? ` · ${fmtDate(sheet.approvedOn)}` : ""}
        </p>
      </div>
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value || "—"}</dd>
    </div>
  );
}

function Block({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <section className="es-block">
      <h2 className="es-block__label">{label}</h2>
      <p className="es-block__body">{value}</p>
    </section>
  );
}

/**
 * Straight to a PDF file, no print dialog. The shared generator is
 * text-only, so the sequence of events is emitted as indented
 * "time — activity — responsible" lines rather than a grid; a real table
 * would need a table plugin for one screen's benefit.
 */
function downloadPdf(sheet: EventSheetRecord) {
  const field = (label: string, value: string): PdfLine[] =>
    value ? [{ text: `${label}:`, bold: true }, { text: value, indent: 12 }] : [];

  const timeRange = [sheet.startTime, sheet.endTime].filter(Boolean).join(" – ");

  generateFormPdf({
    title: sheet.title,
    meta: `Logan High School AFJROTC OH-20221 · Event Sheet · ${fmtDate(sheet.eventDate)}`,
    sections: [
      {
        heading: "The event",
        lines: [
          ...field("Date", fmtDate(sheet.eventDate)),
          ...field("Time", timeRange),
          ...field("Location", sheet.location),
          ...field("Uniform", sheet.uniform),
          ...field("OIC", sheet.oic),
          ...field("NCOIC", sheet.ncoic)
        ]
      },
      {
        heading: "Plan",
        lines: [
          ...field("Purpose", sheet.purpose),
          ...field("Personnel required", sheet.personnelRequired),
          ...field("Equipment & supplies", sheet.equipment),
          ...field("Transportation", sheet.transportation)
        ]
      },
      ...(sheet.timeline.length
        ? [
            {
              heading: "Sequence of events",
              lines: sheet.timeline.map((r) => ({
                text: [r.time || "—", r.activity || "—", r.responsible ? `(${r.responsible})` : ""]
                  .filter(Boolean)
                  .join(" — "),
                indent: 12
              }))
            }
          ]
        : []),
      {
        heading: "Safety, cost, and contact",
        lines: [
          ...field("Safety / risk", sheet.safety),
          ...field("Budget", sheet.budget),
          ...field("Point of contact", [sheet.pocName, sheet.pocPhone, sheet.pocEmail].filter(Boolean).join(" · "))
        ]
      },
      {
        heading: "Approval",
        lines: [
          ...field("Prepared by", [sheet.preparedByName, sheet.preparedOn ? fmtDate(sheet.preparedOn) : ""].filter(Boolean).join(" · ")),
          ...field("Approved by", [sheet.approvedBy, sheet.approvedOn ? fmtDate(sheet.approvedOn) : ""].filter(Boolean).join(" · "))
        ]
      }
    ],
    filename: `event-sheet-${sheet.title.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "untitled"}.pdf`
  });
}
