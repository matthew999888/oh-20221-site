"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import QrCode from "../../QrCode";
import { setInventoryStatus } from "../../_actions";
import type { InventoryItemRow } from "../../types";
import { itemUrl } from "@/lib/serial";

export type ItemEvent = {
  id: string;
  action: string;
  at: string;
  by: string;
  holder: string | null;
};

const ACTION_LABELS: Record<string, string> = {
  "inventory-item.created": "Tagged and added",
  "inventory-item.updated": "Details edited",
  "inventory-item.checked_out": "Checked out",
  "inventory-item.checked_in": "Checked in"
};

export default function ItemDetailClient({
  item: initialItem,
  canEdit,
  events
}: {
  item: InventoryItemRow;
  canEdit: boolean;
  events: ItemEvent[];
}) {
  const [item, setItem] = useState(initialItem);
  const [holder, setHolder] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");

  // The QR encodes an absolute URL so a phone's stock camera app can
  // follow it. The origin is only knowable in the browser, so the code
  // renders one paint late rather than being baked wrong at build time.
  useEffect(() => setOrigin(window.location.origin), []);

  async function move(next: "checked_in" | "checked_out") {
    setBusy(true);
    setError(null);
    try {
      setItem(await setInventoryStatus(item.id, next, holder));
      setHolder("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update the item.");
    } finally {
      setBusy(false);
    }
  }

  const out = item.status === "checked_out";

  return (
    <div className="dash-page">
      <p className="inv-detail__back no-print">
        <Link href="/dashboard/inventory">← Logistics</Link>
      </p>

      <div className="inv-detail">
        <div className="inv-detail__qr">
          {origin && <QrCode value={itemUrl(origin, item.serial)} size={168} />}
          <p className="inv-detail__serial">{item.serial}</p>
          <Link
            className="btn-small no-print"
            href={`/dashboard/inventory/labels?ids=${item.id}`}
            target="_blank"
            rel="noopener"
          >
            <i className="fa-solid fa-print" aria-hidden="true" /> Print label
          </Link>
        </div>

        <div className="inv-detail__body">
          <h1 className="dash-page__title">{item.name}</h1>
          <p className="dash-page__subtitle">
            {item.category ?? "Uncategorised"}
            {item.sku ? ` · SKU ${item.sku}` : ""}
            {item.serialAssigned ? " · serial assigned by hand" : ""}
          </p>

          <dl className="inv-detail__facts">
            <Fact label="Status" value={out ? `Checked out to ${item.assignedTo ?? "—"}` : "In stock"} strong />
            <Fact
              label="Since"
              value={item.statusChangedAt ? new Date(item.statusChangedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—"}
            />
            <Fact label="Location" value={item.location ?? "—"} />
            <Fact label="Condition" value={item.condition ?? "—"} />
            <Fact label="Quantity" value={String(item.quantity)} />
          </dl>

          {item.notes && <p className="inv-detail__notes">{item.notes}</p>}

          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}

          {canEdit && (
            <div className="inv-detail__actions no-print">
              {out ? (
                <button className="btn-small btn-small--primary" disabled={busy} onClick={() => void move("checked_in")}>
                  Check in
                </button>
              ) : (
                <>
                  <input
                    className="form-input"
                    style={{ maxWidth: "16rem" }}
                    placeholder="Checking out to…"
                    value={holder}
                    onChange={(e) => setHolder(e.target.value)}
                  />
                  <button
                    className="btn-small btn-small--primary"
                    disabled={busy || !holder.trim()}
                    onClick={() => void move("checked_out")}
                  >
                    Check out
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <h2 className="content-block__title" style={{ marginTop: "2rem" }}>
        History
      </h2>
      {events.length === 0 ? (
        <p className="content-block__empty">Nothing recorded yet.</p>
      ) : (
        <ul className="inv-history">
          {events.map((event) => (
            <li key={event.id} className="inv-history__row">
              <span className="inv-history__what">
                {ACTION_LABELS[event.action] ?? event.action}
                {event.holder ? ` — ${event.holder}` : ""}
              </span>
              <span className="inv-history__who">{event.by}</span>
              <span className="inv-history__when">
                {new Date(event.at).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Fact({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="inv-detail__fact">
      <dt>{label}</dt>
      <dd className={strong ? "is-strong" : undefined}>{value}</dd>
    </div>
  );
}
