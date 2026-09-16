"use client";

import { useMemo, useState } from "react";
import {
  submitFinanceRequest,
  withdrawFinanceRequest,
  type FinanceRequestInput,
  type FinanceRequestRow
} from "./_actions";
import { formatCents, lineTotalCents, parseDollarsToCents } from "@/lib/money";

/**
 * The unit's purchase request — what a cadet wants Finance to buy, how
 * many, roughly what it costs, and what it is for.
 *
 * Item, quantity and intended use are required; the cadet's name,
 * department and unit cost are not. That split is the unit's, not an
 * invention: a cadet who has spotted a need but has not priced it yet
 * should still be able to file, and let Finance do the pricing.
 *
 * Laid out as a print sheet like the other staff forms, so the same page
 * both submits to the database and prints as a paper request for a
 * signature.
 */

type Errors = Partial<Record<keyof FinanceRequestInput, string>>;

const EMPTY = { item: "", quantity: "1", costPerItem: "", intendedUse: "" };

export default function FinanceRequestForm({
  departments,
  defaultName,
  defaultDepartment,
  initialRequests
}: {
  departments: string[];
  defaultName: string;
  defaultDepartment: string;
  initialRequests: FinanceRequestRow[];
}) {
  const [cadetName, setCadetName] = useState(defaultName);
  const [department, setDepartment] = useState(defaultDepartment);
  const [item, setItem] = useState(EMPTY.item);
  const [quantity, setQuantity] = useState(EMPTY.quantity);
  const [costPerItem, setCostPerItem] = useState(EMPTY.costPerItem);
  const [intendedUse, setIntendedUse] = useState(EMPTY.intendedUse);

  const [requests, setRequests] = useState(initialRequests);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // Shown live under the cost field. The whole point of a purchase
  // request is the number at the bottom, and making a cadet work it out
  // in their head is how a request for 40 of something at $12.50 gets
  // filed without anyone noticing it is a $500 ask.
  const estimate = useMemo(() => {
    const cents = parseDollarsToCents(costPerItem);
    const count = Number(quantity);
    const total = lineTotalCents(count, cents);
    return total === null || !Number.isFinite(count) || count < 1 ? null : total;
  }, [costPerItem, quantity]);

  async function handleSubmit() {
    setSaving(true);
    setSaved(false);
    setErrors({});
    try {
      const result = await submitFinanceRequest({ cadetName, department, item, quantity, costPerItem, intendedUse });

      if (!result.ok) {
        setErrors(result.errors);
        return;
      }

      setRequests((prev) => [result.request, ...prev]);
      // Name and department persist — a cadet filing three requests in a
      // row is filing them for the same person, from the same shop.
      setItem(EMPTY.item);
      setQuantity(EMPTY.quantity);
      setCostPerItem(EMPTY.costPerItem);
      setIntendedUse(EMPTY.intendedUse);
      setSaved(true);
    } catch (e) {
      setErrors({ item: e instanceof Error ? e.message : "Could not submit the request." });
    } finally {
      setSaving(false);
    }
  }

  async function handleWithdraw(id: string, label: string) {
    if (!confirm(`Withdraw the request for ${label}?`)) return;
    setRequests((prev) => prev.filter((r) => r.id !== id));
    await withdrawFinanceRequest(id);
  }

  return (
    <div className="dash-page">
      <h1 className="dash-page__title">Purchase Request</h1>
      <p className="dash-page__subtitle">
        Ask Finance to buy something for your department. Fields marked{" "}
        <span className="req-mark" aria-hidden="true">
          *
        </span>{" "}
        are required. <strong>Submit</strong> sends it to the Finance Officer; Print gives you a paper copy for a
        signature.
      </p>

      <div className="print-sheet">
        <div className="print-sheet__header">
          <p style={{ margin: 0 }}>DEPARTMENT OF AEROSPACE SCIENCE</p>
          <h1>LOGAN HIGH SCHOOL — OH-20221</h1>
          <p>14470 St. Rt. 328 · Logan, OH 43138 · (740) 385-2069</p>
          <h1 style={{ marginTop: "0.75rem" }}>CADET PURCHASE REQUEST</h1>
          <p>
            <em>Submit to the Finance Officer</em>
          </p>
        </div>

        <div className="print-row print-row--two">
          <Field label="Cadet Name: Last, First">
            <input value={cadetName} onChange={(e) => setCadetName(e.target.value)} placeholder="Lehman, Matthew" />
          </Field>

          <Field label="Department">
            {/* A select, not free text: these have to group cleanly on
                the Finance queue, and "Ops" / "operations" / "DO" typed
                three ways would each be their own department there. */}
            <select className="print-select" value={department} onChange={(e) => setDepartment(e.target.value)}>
              <option value="">— Select a department —</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="What is the item?" required error={errors.item}>
          <input
            value={item}
            onChange={(e) => setItem(e.target.value)}
            placeholder="e.g. Ceremonial saber, replacement sling"
            aria-invalid={Boolean(errors.item)}
          />
        </Field>

        <div className="print-row print-row--two">
          <Field label="How many items?" required error={errors.quantity}>
            <input
              type="number"
              min={1}
              step={1}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              aria-invalid={Boolean(errors.quantity)}
            />
          </Field>

          <Field label="What is the cost per item?" error={errors.costPerItem}>
            <input
              value={costPerItem}
              onChange={(e) => setCostPerItem(e.target.value)}
              placeholder="19.99 — leave blank if you don't know"
              inputMode="decimal"
              aria-invalid={Boolean(errors.costPerItem)}
            />
            {estimate !== null && (
              <p className="print-estimate">
                Estimated total: <strong>{formatCents(estimate)}</strong>
              </p>
            )}
          </Field>
        </div>

        <Field label="What is the intended use? How will this help your department?" required error={errors.intendedUse}>
          <textarea
            rows={6}
            value={intendedUse}
            onChange={(e) => setIntendedUse(e.target.value)}
            aria-invalid={Boolean(errors.intendedUse)}
          />
        </Field>

        <div className="print-signature-row print-only">
          <div className="print-field">
            <label>Finance Officer Signature</label>
            <input readOnly value="" />
          </div>
          <div className="print-field">
            <label>Date</label>
            <input readOnly value="" />
          </div>
        </div>
      </div>

      <div className="print-toolbar no-print" style={{ alignItems: "center", flexWrap: "wrap" }}>
        <button className="btn-small btn-small--primary" onClick={handleSubmit} disabled={saving}>
          <i className="fa-solid fa-paper-plane" aria-hidden="true" /> {saving ? "Submitting…" : "Submit to Finance"}
        </button>
        <button className="btn-small" onClick={() => window.print()}>
          <i className="fa-solid fa-print" aria-hidden="true" /> Print
        </button>
        {saved && (
          <span style={{ color: "var(--purple-300)", fontSize: "0.85rem" }}>
            <i className="fa-solid fa-circle-check" aria-hidden="true" /> Sent to the Finance Officer
          </span>
        )}
      </div>

      <section className="dash-card dash-card--full no-print" style={{ marginTop: "2rem" }}>
        <header className="dash-card__header">
          <h2>Your Requests ({requests.length})</h2>
        </header>

        {requests.length === 0 ? (
          <p className="content-block__empty">You haven&apos;t submitted a purchase request yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Qty</th>
                  <th>Each</th>
                  <th>Total</th>
                  <th>Department</th>
                  <th>Submitted</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => {
                  const total = lineTotalCents(r.quantity, r.costPerItemCents);
                  return (
                    <tr key={r.id}>
                      <td>
                        {r.item}
                        <div className="dash-list__meta">{r.intendedUse}</div>
                      </td>
                      <td>{r.quantity}</td>
                      <td>{r.costPerItemCents === null ? "—" : formatCents(r.costPerItemCents)}</td>
                      <td>{total === null ? "—" : formatCents(total)}</td>
                      <td>{r.department ?? "—"}</td>
                      <td>
                        {new Date(r.createdAt).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                          year: "numeric"
                        })}
                      </td>
                      <td>
                        <button
                          className="icon-btn icon-btn--danger"
                          title="Withdraw this request"
                          onClick={() => void handleWithdraw(r.id, r.item)}
                        >
                          <i className="fa-solid fa-trash" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Field({
  label,
  required,
  error,
  children
}: {
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="print-field">
      <label>
        {label}
        {required && (
          <span className="req-mark" title="Required">
            {" "}
            *
          </span>
        )}
      </label>
      {children}
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}
