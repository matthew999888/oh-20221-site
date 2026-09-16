"use client";

import { useMemo, useState } from "react";
import { formatCents, lineTotalCents } from "@/lib/money";

export type QueueRow = {
  id: string;
  cadetName: string;
  department: string | null;
  item: string;
  quantity: number;
  costPerItemCents: number | null;
  intendedUse: string;
  createdAt: string;
  submittedBy: string;
};

/**
 * What the Finance Officer actually needs off this page, in order: what
 * is being asked for, what it adds up to, and who wants it. So the money
 * is summarised at the top rather than left for them to add up — the
 * total of everything outstanding is the number that decides whether the
 * unit can say yes, and it is not a number a table of rows gives you.
 *
 * Requests with no price are counted separately rather than treated as
 * $0. Folding an unpriced request into the total would quietly understate
 * what the unit is on the hook for.
 */
export default function FinanceQueueClient({ rows }: { rows: QueueRow[] }) {
  const [query, setQuery] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [expanded, setExpanded] = useState<string | null>(null);

  const departments = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => r.department && set.add(r.department));
    return Array.from(set).sort();
  }, [rows]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows
      .filter((r) => (departmentFilter === "all" ? true : r.department === departmentFilter))
      .filter((r) =>
        needle
          ? [r.item, r.cadetName, r.department, r.intendedUse, r.submittedBy]
              .filter(Boolean)
              .some((f) => f!.toLowerCase().includes(needle))
          : true
      );
  }, [rows, query, departmentFilter]);

  const totals = useMemo(() => {
    let priced = 0;
    let unpriced = 0;
    for (const r of filtered) {
      const total = lineTotalCents(r.quantity, r.costPerItemCents);
      if (total === null) unpriced++;
      else priced += total;
    }
    return { priced, unpriced };
  }, [filtered]);

  return (
    <div className="dash-page">
      <h1 className="dash-page__title">Purchase Requests</h1>
      <p className="dash-page__subtitle">
        Every request cadets have filed with Finance, most recent first. Cadets see only their own.
      </p>

      <div className="inv-summary">
        <span className="inv-summary__stat">
          <strong>{filtered.length}</strong> request{filtered.length === 1 ? "" : "s"}
        </span>
        <span className="inv-summary__stat">
          <strong>{formatCents(totals.priced)}</strong> requested
        </span>
        {totals.unpriced > 0 && (
          <span className="inv-summary__stat inv-summary__stat--muted">
            {totals.unpriced} not priced yet — not counted above
          </span>
        )}
      </div>

      <div className="inv-toolbar no-print">
        <input
          className="form-input inv-toolbar__search"
          type="search"
          placeholder="Search item, cadet, department, reason…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          className="form-input inv-toolbar__filter"
          value={departmentFilter}
          onChange={(e) => setDepartmentFilter(e.target.value)}
        >
          <option value="all">All departments</option>
          {departments.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <button className="btn-small" onClick={() => window.print()}>
          <i className="fa-solid fa-print" aria-hidden="true" /> Print list
        </button>
      </div>

      <div className="table-scroll" style={{ marginTop: "1rem" }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Qty</th>
              <th>Each</th>
              <th>Total</th>
              <th>Cadet</th>
              <th>Department</th>
              <th>Filed</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="content-block__empty">
                  {rows.length === 0 ? "No purchase requests have been filed yet." : "No requests match this filter."}
                </td>
              </tr>
            )}

            {filtered.map((r) => {
              const total = lineTotalCents(r.quantity, r.costPerItemCents);
              const open = expanded === r.id;
              return (
                <tr key={r.id} onClick={() => setExpanded(open ? null : r.id)} style={{ cursor: "pointer" }}>
                  <td>
                    <span className="fin-item">
                      <i
                        className={`fa-solid fa-chevron-${open ? "down" : "right"} fin-item__chevron`}
                        aria-hidden="true"
                      />
                      {r.item}
                    </span>
                    {/* Collapsed by default: the reason is the longest
                        field on the form and would set the row height
                        for the whole table if it were always shown. */}
                    <div className={open ? "fin-reason is-open" : "fin-reason"}>{r.intendedUse}</div>
                    {open && r.submittedBy !== r.cadetName && (
                      <div className="dash-list__meta">Filed by {r.submittedBy}</div>
                    )}
                  </td>
                  <td>{r.quantity}</td>
                  <td>{r.costPerItemCents === null ? "—" : formatCents(r.costPerItemCents)}</td>
                  <td>{total === null ? <span className="fin-unpriced">not priced</span> : formatCents(total)}</td>
                  <td>{r.cadetName}</td>
                  <td>{r.department ?? "—"}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {new Date(r.createdAt).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric"
                    })}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
