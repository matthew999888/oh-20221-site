"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import QrCode from "../../QrCode";
import CheckoutRecipientField from "../../CheckoutRecipientField";
import { moveInventoryCopies, restoreInventoryCopy } from "../../_actions";
import type { InventoryItemRow } from "../../types";
import type { StockMovement } from "@/lib/inventory-stock";
import { hasCheckoutRecipient, type CheckoutCadet, type CheckoutRecipient } from "@/lib/inventory-recipient";
import { itemUrl } from "@/lib/serial";

export type ItemEvent = {
  id: string;
  action: string;
  at: string;
  by: string;
  holder: string | null;
  quantity: number | null;
  needsAttention: boolean;
};

const ACTION_LABELS: Record<string, string> = {
  "inventory-item.created": "Tagged and added",
  "inventory-item.updated": "Details edited",
  "inventory-item.checked_out": "Checked out",
  "inventory-item.checked_in": "Checked in",
  "inventory-item.restored": "Returned to available stock"
};

export default function ItemDetailClient({
  item: initialItem,
  canEdit,
  events,
  roster
}: {
  item: InventoryItemRow;
  canEdit: boolean;
  events: ItemEvent[];
  roster: CheckoutCadet[];
}) {
  const router = useRouter();
  const [item, setItem] = useState(initialItem);
  const [recipient, setRecipient] = useState<CheckoutRecipient | null>(null);
  const [copies, setCopies] = useState("1");
  const [needsAttention, setNeedsAttention] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");

  // The QR encodes an absolute URL so a phone's stock camera app can
  // follow it. The origin is only knowable in the browser, so the code
  // renders one paint late rather than being baked wrong at build time.
  useEffect(() => setOrigin(window.location.origin), []);
  useEffect(() => setItem(initialItem), [initialItem]);

  async function move(movement: StockMovement) {
    setBusy(true);
    setError(null);
    try {
      const result = await moveInventoryCopies(item.id, movement);
      if (!result.ok) {
        setError(result.error);
        router.refresh();
        return;
      }
      setItem(result.value);
      setNeedsAttention(false);
      if (movement.kind === "checked_out") {
        setRecipient(null);
        setCopies("1");
      }
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update the item.");
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    setBusy(true);
    setError(null);
    try {
      const result = await restoreInventoryCopy(item.id);
      if (!result.ok) setError(result.error);
      else setItem(result.value);
      router.refresh();
    } catch {
      setError("Could not return the copy to available stock.");
    } finally {
      setBusy(false);
    }
  }

  const out = item.checkedOutQuantity > 0;
  const grouped = item.quantity > 1;
  const checkoutQuantity = grouped ? Number(copies) : 1;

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
            <Fact label="Status" value={grouped
              ? `${item.availableQuantity} available · ${item.checkedOutQuantity} checked out`
              : out ? `Checked out to ${item.assignedTo ?? "—"}` : item.needsAttentionQuantity ? "Needs attention" : "In stock"} strong />
            <Fact
              label="Since"
              value={item.statusChangedAt ? new Date(item.statusChangedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—"}
            />
            <Fact label="Location" value={item.location ?? "—"} />
            {item.size && <Fact label="Size" value={item.size} />}
            <Fact label="Condition" value={item.condition ?? "—"} />
            <Fact label="Quantity" value={String(item.quantity)} />
            {item.lowStockThreshold !== null && <Fact label="Low-stock threshold" value={String(item.lowStockThreshold)} />}
            {item.needsAttentionQuantity > 0 && <Fact label="Needs attention" value={String(item.needsAttentionQuantity)} />}
          </dl>

          {item.notes && <p className="inv-detail__notes">{item.notes}</p>}

          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}

          {canEdit && item.needsAttentionQuantity > 0 && <button className="btn-small no-print" disabled={busy}
            onClick={() => void restore()}>Mark 1 ready to issue</button>}
          {canEdit && out && <label className="form-label inv-return-condition no-print">
            Return condition
            <select className="form-input" value={needsAttention ? "attention" : "ready"}
              onChange={(e) => setNeedsAttention(e.target.value === "attention")}>
              <option value="ready">Ready to issue</option>
              <option value="attention">Needs attention</option>
            </select>
          </label>}

          {grouped && out && (
            <section aria-labelledby="checked-out-copies">
              <h2 className="content-block__title" id="checked-out-copies">Checked-out copies</h2>
              <ul className="dash-list">
                {item.checkouts.map((checkout) => (
                  <li key={checkout.id ?? "legacy"}>
                    <span>{checkout.holder || "Holder not recorded"} · {checkout.quantity} out</span>
                    {canEdit && (
                      <button className="btn-small no-print" disabled={busy}
                        aria-label={`Check in one copy from ${checkout.holder || "unrecorded holder"}`}
                        onClick={() => void move({ kind: "checked_in", checkoutId: checkout.id, quantity: 1, needsAttention })}>
                        Check in 1
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {canEdit && (
            <div className="inv-detail__actions no-print">
              {!grouped && out ? (
                <button className="btn-small btn-small--primary" disabled={busy}
                  onClick={() => void move({ kind: "checked_in", checkoutId: item.checkouts[0]?.id, quantity: 1, needsAttention })}>
                  Check in
                </button>
              ) : item.availableQuantity > 0 && (
                <>
                  <CheckoutRecipientField roster={roster} value={recipient} onChange={setRecipient} />
                  {grouped && (
                    <label className="form-label">
                      Copies
                      <input className="form-input" type="number" min={1} max={item.availableQuantity}
                        value={copies} onChange={(e) => setCopies(e.target.value)} />
                    </label>
                  )}
                  <button
                    className="btn-small btn-small--primary"
                    disabled={busy || !hasCheckoutRecipient(recipient) || !Number.isInteger(checkoutQuantity) ||
                      checkoutQuantity < 1 || checkoutQuantity > item.availableQuantity}
                    onClick={() => recipient && void move({ kind: "checked_out", ...recipient, quantity: checkoutQuantity })}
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
                {event.quantity && event.quantity > 1 ? ` · ${event.quantity} copies` : ""}
                {event.holder ? ` — ${event.holder}` : ""}
                {event.needsAttention ? " · Needs attention" : ""}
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
