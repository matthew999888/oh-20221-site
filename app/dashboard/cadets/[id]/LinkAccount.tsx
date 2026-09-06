"use client";

import { useState } from "react";
import { linkPortalAccount } from "../_actions";

export type AccountOption = { id: string; name: string; email: string };

/**
 * Attaches a portal account to this cadet.
 *
 * This is the join that makes a cadet's own work reach the promotion
 * process: without it a portal test attempt belongs to an account that
 * no roster entry claims, so the tracker cannot see it and the
 * auto-link on submission has nothing to attach to.
 */
export default function LinkAccount({
  rosterEntryId,
  linked,
  candidates
}: {
  rosterEntryId: string;
  linked: AccountOption | null;
  candidates: AccountOption[];
}) {
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function run(userId: string | null) {
    setBusy(true);
    setError(null);
    try {
      await linkPortalAccount(rosterEntryId, userId);
      setDone(userId ? "Account linked. Their portal tests now feed the promotion tracker." : "Account unlinked.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not change the account link.");
    } finally {
      setBusy(false);
    }
  }

  if (linked) {
    return (
      <div className="btn-row" style={{ marginTop: "0.75rem" }}>
        <button className="btn-small" disabled={busy} onClick={() => run(null)}>
          {busy ? "Unlinking…" : "Unlink this account"}
        </button>
        {error && <span className="field-error">{error}</span>}
        {done && <span className="info-card__meta">{done}</span>}
      </div>
    );
  }

  return (
    <div style={{ marginTop: "0.75rem" }}>
      {candidates.length === 0 ? (
        <p className="content-block__empty">
          No unlinked portal accounts to attach. Accounts appear here once they are approved.
        </p>
      ) : (
        <div className="btn-row">
          <label className="form-label" style={{ flexDirection: "column", alignItems: "stretch", marginBottom: 0 }}>
            Link a portal account
            <select className="form-input" value={choice} onChange={(e) => setChoice(e.target.value)}>
              <option value="">Select an account…</option>
              {candidates.map((u) => (
                <option value={u.id} key={u.id}>
                  {u.name} — {u.email}
                </option>
              ))}
            </select>
          </label>
          <button
            className="btn-small btn-small--primary"
            disabled={busy || !choice}
            onClick={() => run(choice)}
          >
            {busy ? "Linking…" : "Link account"}
          </button>
        </div>
      )}
      {error && <p className="field-error">{error}</p>}
      {done && <p className="content-block__empty">{done}</p>}
    </div>
  );
}
