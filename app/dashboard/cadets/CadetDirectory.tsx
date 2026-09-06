"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

export type CadetListItem = {
  id: string;
  name: string;
  flight: string | null;
  rank: string | null;
  grade: number | null;
  positionTitle: string | null;
  active: boolean;
  hasAccount: boolean;
  promotionCases: number;
  comments: number;
  events: number;
};

/**
 * Search + flight filter over the roster. A unit of a couple of hundred
 * cadets is past the point where scanning an alphabetical list is
 * reasonable, and the Personnel Officer usually arrives knowing exactly
 * which cadet they came for.
 */
export default function CadetDirectory({ cadets }: { cadets: CadetListItem[] }) {
  const [query, setQuery] = useState("");
  const [flight, setFlight] = useState("all");
  const [showInactive, setShowInactive] = useState(false);

  const flights = useMemo(
    () => Array.from(new Set(cadets.map((c) => c.flight).filter((f): f is string => Boolean(f)))).sort(),
    [cadets]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cadets.filter((c) => {
      if (!showInactive && !c.active) return false;
      if (flight !== "all" && (c.flight ?? "") !== flight) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.rank ?? "").toLowerCase().includes(q) ||
        (c.positionTitle ?? "").toLowerCase().includes(q)
      );
    });
  }, [cadets, query, flight, showInactive]);

  const inactiveCount = cadets.filter((c) => !c.active).length;

  return (
    <>
      <section className="dash-card dash-card--full">
        <div className="cd-filters">
          <label className="form-label">
            Search
            <input
              className="form-input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Name, rank, or staff position"
            />
          </label>
          <label className="form-label">
            Flight
            <select className="form-input" value={flight} onChange={(e) => setFlight(e.target.value)}>
              <option value="all">All flights</option>
              {flights.map((f) => (
                <option value={f} key={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
          {inactiveCount > 0 && (
            <label className="cd-filters__check">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
              />
              Show {inactiveCount} inactive
            </label>
          )}
        </div>

        <p className="content-block__empty">
          {filtered.length} of {cadets.length} cadets
        </p>

        {filtered.length === 0 ? (
          <p className="content-block__empty">No cadets match that search.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Cadet</th>
                <th>Rank</th>
                <th>Flight</th>
                <th>Grade</th>
                <th>Staff position</th>
                <th>Promotions</th>
                <th>Events</th>
                <th>Comments</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id} className={c.active ? undefined : "cd-row--inactive"}>
                  <td>
                    <Link href={`/dashboard/cadets/${c.id}`}>{c.name}</Link>
                    {!c.hasAccount && <span className="info-card__meta"> · no portal account</span>}
                    {!c.active && <span className="info-card__meta"> · inactive</span>}
                  </td>
                  <td>{c.rank ?? "—"}</td>
                  <td>{c.flight ?? "—"}</td>
                  <td>{c.grade ?? "—"}</td>
                  <td>{c.positionTitle ?? "—"}</td>
                  <td>{c.promotionCases || "—"}</td>
                  <td>{c.events || "—"}</td>
                  <td>{c.comments || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
