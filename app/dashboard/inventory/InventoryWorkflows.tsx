"use client";

import { useState } from "react";
import Link from "next/link";
import type { CheckoutCadet, CheckoutRecipient } from "@/lib/inventory-recipient";
import { hasCheckoutRecipient } from "@/lib/inventory-recipient";
import { serialFromScan } from "@/lib/serial";
import CheckoutRecipientField from "./CheckoutRecipientField";
import { moveInventoryBatch } from "./_actions";
import type { InventoryHandoff, InventoryItemRow } from "./types";
import type { StockMovement } from "@/lib/inventory-stock";

export default function InventoryWorkflows({ mode, items, roster, editable, onChanged }: {
  mode: "issue" | "lookup";
  items: InventoryItemRow[];
  roster: CheckoutCadet[];
  editable: boolean;
  onChanged: (items: InventoryItemRow[]) => void;
}) {
  const [recipient, setRecipient] = useState<CheckoutRecipient | null>(null);
  const [issue, setIssue] = useState<Record<string, number>>({});
  const [selectedItem, setSelectedItem] = useState("");
  const [lookup, setLookup] = useState("");
  const [cadetId, setCadetId] = useState("");
  const [returns, setReturns] = useState<Record<string, { selected: boolean; damaged: boolean }>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [handoff, setHandoff] = useState<InventoryHandoff | null>(null);

  const available = items.filter((item) => item.availableQuantity > 0);
  const issueRows = items.filter((item) => item.id in issue);
  const query = lookup.trim().toLowerCase();
  const hasLookup = Boolean(cadetId || query);
  const rosterNames = new Map(roster.map((cadet) => [cadet.id, cadet.name]));
  const loans = hasLookup ? items.flatMap((item) => item.checkouts.map((checkout) => ({
    item, checkout, key: checkout.id ?? `legacy-${item.id}`
  }))).filter(({ checkout }) => {
    if (cadetId) return checkout.rosterEntryId === cadetId;
    const rosterName = rosterNames.get(checkout.rosterEntryId ?? "");
    return [checkout.holder, rosterName].some((name) => name?.toLowerCase().includes(query));
  }) : [];

  function changeLookup(name: string, id: string) {
    setLookup(name);
    setCadetId(id);
    setReturns({});
    setNotice("");
    setError("");
  }

  function add(serial: string) {
    setError("");
    setNotice("");
    const item = available.find((entry) => entry.serial === serialFromScan(serial));
    if (!item || (issue[item.id] ?? 0) >= item.availableQuantity) {
      setError("That label has no additional copies available.");
      return;
    }
    setIssue({ ...issue, [item.id]: (issue[item.id] ?? 0) + 1 });
    setSelectedItem("");
  }

  async function submit(lines: { id: string; movement: StockMovement }[], message: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await moveInventoryBatch(lines);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onChanged(result.value.items);
      setHandoff(result.value.handoff);
      setIssue({});
      setReturns({});
      setNotice(message);
    } catch {
      setError("Could not save the batch. Refresh before retrying.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
    <section className="dash-card inv-workflow no-print" aria-labelledby="inventory-workflow-heading">
      <h2 id="inventory-workflow-heading">{mode === "issue" ? "Issue gear" : "Outstanding gear"}</h2>
      <fieldset className="inv-workflow__fields" disabled={busy}>
      {mode === "issue" ? (
        <>
          <CheckoutRecipientField roster={roster} value={recipient} onChange={setRecipient} />
          <div className="btn-row">
            <label className="form-label">Item
              <select className="form-input" value={selectedItem} onChange={(e) => setSelectedItem(e.target.value)}>
                <option value="">Choose an item</option>
                {available.map((item) => <option key={item.id} value={item.serial}>
                  {item.name}{item.size ? ` · ${item.size}` : ""} · {item.serial}
                </option>)}
              </select>
            </label>
            <button className="btn-small" disabled={!selectedItem || busy} onClick={() => add(selectedItem)}>Add to issue</button>
          </div>
          <form className="btn-row" onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            add(String(new FormData(form).get("serial") ?? ""));
            form.reset();
          }}>
            <label className="form-label">Scan or type a serial
              <input name="serial" className="form-input" autoComplete="off" autoCapitalize="characters" required />
            </label>
            <button className="btn-small" disabled={busy}>Add label</button>
          </form>
          {issueRows.map((item) => (
            <div className="btn-row" key={item.id}>
              <span>{item.name}{item.size ? ` · ${item.size}` : ""} · {item.serial} · {item.availableQuantity} available</span>
              <label className="form-label">Copies
                <input className="form-input inv-copies-input" type="number" min={1} max={item.availableQuantity}
                  value={issue[item.id]} onChange={(e) => setIssue({ ...issue, [item.id]: e.target.valueAsNumber || 0 })} />
              </label>
              <button className="btn-small" onClick={() => setIssue((current) => {
                const next = { ...current };
                delete next[item.id];
                return next;
              })}>Remove</button>
            </div>
          ))}
          <button className="btn-small btn-small--primary" disabled={busy || !hasCheckoutRecipient(recipient) || !issueRows.length ||
            issueRows.some((item) => !Number.isInteger(issue[item.id]) || issue[item.id] < 1 || issue[item.id] > item.availableQuantity)}
            onClick={() => recipient && void submit(issueRows.map((item) => ({
              id: item.id, movement: { kind: "checked_out", quantity: issue[item.id], ...recipient }
            })), "Items checked out.")}>Check out selected items</button>
        </>
      ) : (
        <>
          <div className="btn-row">
            {roster.length > 0 && <label className="form-label">Cadet from roster
              <select className="form-input" value={cadetId} onChange={(e) => changeLookup("", e.target.value)}>
                <option value="">Choose a cadet</option>
                {roster.map((cadet) => <option key={cadet.id} value={cadet.id}>
                  {cadet.name}{cadet.flight ? ` · ${cadet.flight}` : ""}{cadet.grade ? ` · Grade ${cadet.grade}` : ""}
                </option>)}
              </select>
            </label>}
            <label className="form-label">Search by holder name
              <input className="form-input" type="search" value={lookup} onChange={(e) => changeLookup(e.target.value, "")} />
            </label>
          </div>
          {hasLookup && !loans.length && <p role="status">No outstanding gear for this search.</p>}
          {loans.length > 0 && <ul className="inv-loans">
            {loans.map(({ item, checkout, key }) => (
              <li key={key}>
                <Link href={`/dashboard/inventory/item/${encodeURIComponent(item.serial)}`}>{item.name}</Link>
                <dl>
                  <div><dt>Holder</dt><dd>{checkout.holder ?? "Not recorded"}</dd></div>
                  <div><dt>Label</dt><dd>{item.serial}</dd></div>
                  <div><dt>Size</dt><dd>{item.size ?? "Not recorded"}</dd></div>
                  <div><dt>Quantity</dt><dd>{checkout.quantity}</dd></div>
                  <div><dt>Issued</dt><dd>{checkout.checkedOutAt ?
                    <time dateTime={checkout.checkedOutAt}>{new Date(checkout.checkedOutAt).toLocaleDateString()}</time> : "Not recorded"}</dd></div>
                </dl>
                {editable && <div className="btn-row">
                  <label><input type="checkbox" checked={returns[key]?.selected ?? false} onChange={(e) =>
                    setReturns({ ...returns, [key]: { selected: e.target.checked, damaged: returns[key]?.damaged ?? false } })
                  } /> Return {checkout.quantity === 1 ? "1 copy" : `all ${checkout.quantity} copies`}</label>
                  {returns[key]?.selected && <label><input type="checkbox" checked={returns[key].damaged} onChange={(e) =>
                    setReturns({ ...returns, [key]: { selected: true, damaged: e.target.checked } })
                  } /> Needs attention</label>}
                </div>}
              </li>
            ))}
          </ul>}
          {editable && loans.length > 0 && (
            <button className="btn-small btn-small--primary" disabled={busy || !loans.some(({ key }) => returns[key]?.selected)}
              onClick={() => void submit(loans.filter(({ key }) => returns[key]?.selected).map(({ item, checkout, key }) => ({
                id: item.id, movement: { kind: "checked_in", checkoutId: checkout.id, quantity: checkout.quantity, needsAttention: returns[key].damaged }
              })), "Selected gear checked in.")}>Check in selected gear</button>
          )}
        </>
      )}
      </fieldset>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert" className="field-error">{error}</p>}
      {handoff && <button className="btn-small" onClick={() => window.print()}>Print handoff summary</button>}
    </section>
    {handoff && <HandoffSheet handoff={handoff} />}
    </>
  );
}

function HandoffSheet({ handoff }: { handoff: InventoryHandoff }) {
  return (
    <section className="print-sheet print-flow inv-handoff-print">
      <header className="print-sheet__header">
        <h1>Gear handoff summary</h1>
        <p>Issued {new Date(handoff.issuedAt).toLocaleString()} by {handoff.issuedBy}</p>
      </header>
      <table>
        <thead>
          <tr><th scope="col">Recipient</th><th scope="col">Item</th><th scope="col">Label</th><th scope="col">Size</th><th scope="col">Quantity</th></tr>
        </thead>
        <tbody>
          {handoff.items.map((item) => <tr key={item.serial}>
            <td>{item.holder}</td><td>{item.name}</td><td>{item.serial}</td><td>{item.size ?? "—"}</td><td>{item.quantity}</td>
          </tr>)}
        </tbody>
      </table>
    </section>
  );
}
