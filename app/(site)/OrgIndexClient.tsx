"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

export type OrgItem = { id: string; name: string; slug: string };
export type OrgGroupView = { label: string; blurb: string; items: OrgItem[] };

/**
 * The department / team index.
 *
 * Two changes over the old flat grid, both aimed at the same problem —
 * twenty alphabetised cards told a visitor nothing and made them read
 * all twenty to find one. Now the list is grouped the way the unit is
 * actually organised, and a filter box narrows it as you type. The
 * filter is client-side because the whole list is already on the page;
 * a round-trip per keystroke would be slower and would break for a
 * visitor whose connection drops mid-search.
 */
export default function OrgIndexClient({
  groups,
  basePath,
  ctaLabel,
  searchLabel,
  emptyLabel
}: {
  groups: OrgGroupView[];
  basePath: string;
  ctaLabel: string;
  searchLabel: string;
  emptyLabel: string;
}) {
  const [query, setQuery] = useState("");

  const total = useMemo(() => groups.reduce((n, g) => n + g.items.length, 0), [groups]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map((g) => ({ ...g, items: g.items.filter((i) => i.name.toLowerCase().includes(q)) }))
      .filter((g) => g.items.length > 0);
  }, [groups, query]);

  const shown = filtered.reduce((n, g) => n + g.items.length, 0);

  return (
    <>
      <div className="pub-filters">
        <label className="pub-field">
          <span className="pub-field__label">{searchLabel}</span>
          <input
            className="pub-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Start typing a name…"
          />
        </label>
        <p className="pub-result-count" role="status">
          {query.trim() ? `${shown} of ${total} shown` : `${total} in total`}
        </p>
      </div>

      {filtered.length === 0 ? (
        <p className="pub-empty">{emptyLabel}</p>
      ) : (
        filtered.map((g) => (
          <section className="org-group" key={g.label}>
            <div className="pub-sectionhead">
              <h2 className="pub-h2">{g.label}</h2>
              <p className="pub-sectionhead__aside">{g.blurb}</p>
            </div>
            <div className="pub-grid">
              {g.items.map((item) => (
                <Link href={`${basePath}/${item.slug}`} key={item.id} className="pub-card">
                  <h3 className="pub-card__title">{item.name}</h3>
                  <span className="pub-viewall" style={{ marginTop: "auto" }}>
                    {ctaLabel}
                    <i className="fa-solid fa-arrow-right" aria-hidden="true" />
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ))
      )}
    </>
  );
}
