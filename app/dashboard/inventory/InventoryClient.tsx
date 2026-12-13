"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  createInventoryItems,
  deleteInventoryItem,
  moveInventoryCopies,
  updateInventoryItem,
  type CreateInventoryInput,
  type InventoryItemInput
} from "./_actions";
import type { InventoryItemRow } from "./types";
import ScannerPanel from "./ScannerPanel";
import QrCode from "./QrCode";
import CheckoutRecipientField from "./CheckoutRecipientField";
import InventoryWorkflows from "./InventoryWorkflows";
import { hasCheckoutRecipient, type CheckoutCadet, type CheckoutRecipient } from "@/lib/inventory-recipient";
import { expandSerialBase, itemUrl, normalizeSerial, SERIAL_PREFIX } from "@/lib/serial";

/* =====================================================================
   Logistics — the unit's serialized property book
   ---------------------------------------------------------------------
   Each row has one label for an individual item or a group of copies.
===================================================================== */

/** Selecting more than this for one print run is a mistake, not a plan. */
const MAX_SELECTION = 200;

const EMPTY_FORM: FormState = {
  serial: "",
  name: "",
  category: "",
  sku: "",
  size: "",
  howMany: "1",
  lowStockThreshold: "",
  tagEach: false,
  condition: "",
  location: "",
  assignedTo: "",
  notes: ""
};

type FormState = {
  serial: string;
  name: string;
  category: string;
  sku: string;
  size: string;
  howMany: string;
  lowStockThreshold: string;
  tagEach: boolean;
  condition: string;
  location: string;
  assignedTo: string;
  notes: string;
};

export default function InventoryClient({ initial, canEdit, roster }: {
  initial: InventoryItemRow[];
  canEdit: boolean;
  roster: CheckoutCadet[];
}) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [composing, setComposing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [qrItem, setQrItem] = useState<InventoryItemRow | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [locationFilter, setLocationFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "checked_in" | "checked_out" | "low" | "attention">("all");
  const [workflow, setWorkflow] = useState<"lookup" | "issue" | null>(null);
  const [checkoutTargetId, setCheckoutTargetId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  useEffect(() => setItems(initial), [initial]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => i.category && set.add(i.category));
    return Array.from(set).sort();
  }, [items]);
  const locations = useMemo(() => Array.from(new Set(items.flatMap((item) => item.location ? [item.location] : []))).sort(), [items]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items
      .filter((i) => (categoryFilter === "all" ? true : i.category === categoryFilter))
      .filter((i) => !locationFilter || i.location === locationFilter)
      .filter((i) => statusFilter === "all" ||
        (statusFilter === "low" ? isLowStock(i) : statusFilter === "attention" ? i.needsAttentionQuantity > 0
          : statusFilter === "checked_in" ? i.availableQuantity > 0 : i.checkedOutQuantity > 0))
      .filter((i) =>
        needle
          ? [i.serial, i.name, i.sku, i.size, i.category, i.location, i.assignedTo, ...i.checkouts.map((checkout) => checkout.holder)]
              .filter(Boolean)
              .some((field) => field!.toLowerCase().includes(needle))
          : true
      )
      .sort((a, b) => a.serial.localeCompare(b.serial, undefined, { numeric: true }));
  }, [items, query, categoryFilter, locationFilter, statusFilter]);

  const counts = useMemo(
    () => ({
      available: items.reduce((total, item) => total + item.availableQuantity, 0),
      out: items.reduce((total, item) => total + item.checkedOutQuantity, 0),
      attention: items.reduce((total, item) => total + item.needsAttentionQuantity, 0),
      low: items.filter(isLowStock).length
    }),
    [items]
  );

  const mergeItem = useCallback((item: InventoryItemRow) => {
    setItems((prev) => {
      const index = prev.findIndex((i) => i.id === item.id);
      if (index === -1) return [...prev, item];
      const next = [...prev];
      next[index] = item;
      return next;
    });
  }, []);

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    const visible = filtered.map((i) => i.id);
    const allSelected = visible.length > 0 && visible.every((id) => selected.has(id));
    setSelected(allSelected ? new Set() : new Set(visible.slice(0, MAX_SELECTION)));
  }

  async function handleCreate(form: FormState) {
    const howMany = Math.max(1, Math.trunc(Number(form.howMany) || 1));
    const input: CreateInventoryInput = {
      serial: form.serial,
      unitCount: form.tagEach ? howMany : 1,
      name: form.name,
      category: form.category,
      sku: form.sku,
      size: form.size,
      quantity: form.tagEach ? 1 : howMany,
      lowStockThreshold: form.lowStockThreshold === "" ? null : Number(form.lowStockThreshold),
      condition: form.condition,
      location: form.location,
      assignedTo: form.assignedTo,
      notes: form.notes
    };

    setBusy(true);
    setError(null);
    try {
      const result = await createInventoryItems(input);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setItems((prev) => [...prev, ...result.value]);
      setSelected(new Set(result.value.map((i) => i.id)));
      setComposing(false);
      setFlash(
        result.value.length === 1
          ? `Added ${result.value[0].serial}. It's selected — print its label when you're ready.`
          : `Added ${result.value.length} items, ${result.value[0].serial} through ${result.value[result.value.length - 1].serial}. All selected for printing.`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add the item.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdate(id: string, form: FormState) {
    setBusy(true);
    setError(null);
    try {
      const result = await updateInventoryItem(id, {
        serial: form.serial,
        name: form.name,
        category: form.category,
        sku: form.sku,
        size: form.size,
        quantity: Math.max(0, Math.trunc(Number(form.howMany) || 0)),
        lowStockThreshold: form.lowStockThreshold === "" ? null : Number(form.lowStockThreshold),
        condition: form.condition,
        location: form.location,
        assignedTo: form.assignedTo,
        notes: form.notes
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      mergeItem(result.value);
      setEditingId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the item.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(item: InventoryItemRow) {
    if (!confirm(`Delete ${item.serial} — ${item.name}?\n\nThe printed label will stop resolving.`)) return;
    setBusy(true);
    setError(null);
    try {
      const result = await deleteInventoryItem(item.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setItems((prev) => prev.filter((i) => i.id !== item.id));
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete the item.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckout(id: string, recipient: CheckoutRecipient, quantity: number) {
    setBusy(true);
    setError(null);
    try {
      const result = await moveInventoryCopies(id, { kind: "checked_out", quantity, ...recipient });
      if (!result.ok) {
        setError(result.error);
        router.refresh();
        return;
      }
      mergeItem(result.value);
      setCheckoutTargetId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update the item.");
    } finally {
      setBusy(false);
    }
  }

  const selectedIds = filtered.filter((i) => selected.has(i.id)).map((i) => i.id);
  const labelHref =
    selectedIds.length > 0
      ? `/dashboard/inventory/labels?ids=${selectedIds.slice(0, MAX_SELECTION).join(",")}`
      : "/dashboard/inventory/labels?all=1";

  const stockCards = [
    { status: "checked_in", label: "Available", count: counts.available },
    { status: "checked_out", label: "Checked out", count: counts.out },
    { status: "attention", label: "Needs attention", count: counts.attention },
    { status: "low", label: "Low stock", count: counts.low }
  ] as const;

  return (
    <div className="dash-page">
      <header className="inv-hub-header no-print">
        <h1 className="dash-page__title">Logistics Hub</h1>
        <div className="inv-hub-actions" aria-label="Daily operations">
          <button className="btn-small" aria-pressed={scanning} onClick={() => {
            setWorkflow(null);
            setScanning(!scanning);
          }}><i className="fa-solid fa-qrcode" aria-hidden="true" /> Scan</button>
          {canEdit && <button className="btn-small btn-small--primary" aria-pressed={workflow === "issue"} onClick={() => {
            setScanning(false);
            setWorkflow(workflow === "issue" ? null : "issue");
          }}><i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" /> Issue</button>}
          <button className="btn-small" aria-pressed={workflow === "lookup"} onClick={() => {
            setScanning(false);
            setWorkflow(workflow === "lookup" ? null : "lookup");
          }}><i className="fa-solid fa-rotate-left" aria-hidden="true" /> {canEdit ? "Return" : "Cadet gear"}</button>
        </div>
      </header>

      {scanning && (
        <ScannerPanel canEdit={canEdit} roster={roster} onItemChanged={mergeItem} onClose={() => setScanning(false)} />
      )}
      {workflow && (
        <InventoryWorkflows key={workflow} mode={workflow} items={items} roster={roster} editable={canEdit}
          onChanged={(updated) => updated.forEach(mergeItem)} />
      )}

      <div className="inv-stock-cards no-print" aria-label="Stock totals">
        {stockCards.map(({ status, label, count }) => (
          <button key={status} className="inv-stock-card" type="button" aria-pressed={statusFilter === status}
            aria-controls="inventory-list" onClick={() => {
              setStatusFilter(statusFilter === status ? "all" : status);
              setQuery("");
              setCategoryFilter("all");
              setLocationFilter("");
            }}>
            <span>{label}</span>
            <span className="inv-stock-card__total"><strong>{count}</strong>{" "}
              {status === "low" ? (count === 1 ? "item" : "items") : (count === 1 ? "copy" : "copies")}
            </span>
          </button>
        ))}
      </div>

      <section id="inventory-list" className="no-print" aria-labelledby="inventory-heading">
      <h2 id="inventory-heading">Inventory</h2>
      <div className="inv-toolbar no-print">
        <input
          className="form-input inv-toolbar__search"
          aria-label="Search inventory"
          placeholder="Search serial, item, size, or holder"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          type="search"
        />
        <select className="form-input inv-toolbar__filter" aria-label="Category" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          className="form-input inv-toolbar__filter"
          aria-label="Stock status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
        >
          <option value="all">All statuses</option>
          <option value="checked_in">Available</option>
          <option value="checked_out">Checked out</option>
          <option value="low">Low stock</option>
          <option value="attention">Needs attention</option>
        </select>

        <select className="form-input" aria-label="Storage location" value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)}>
          <option value="">All locations</option>
          {locations.map((location) => <option key={location}>{location}</option>)}
        </select>

        <Link className="btn-small" href={labelHref} target="_blank" rel="noopener">
          <i className="fa-solid fa-print" aria-hidden="true" />{" "}
          {selectedIds.length > 0 ? `Print ${selectedIds.length} label${selectedIds.length === 1 ? "" : "s"}` : "Print all labels"}
        </Link>

        {canEdit && (
          <button
            className="btn-small btn-small--primary"
            onClick={() => {
              setComposing(true);
              setEditingId(null);
            }}
          >
            <i className="fa-solid fa-plus" aria-hidden="true" /> Add item
          </button>
        )}
      </div>

      {!canEdit && (
        <p className="content-block__empty" style={{ marginTop: "0.5rem" }}>
          <i className="fa-solid fa-eye" aria-hidden="true" /> You have view-only access to logistics. You can still scan and
          print labels.
        </p>
      )}

      {error && (
        <p className="field-error no-print" role="alert">
          {error}
        </p>
      )}
      {flash && (
        <p className="inv-flash no-print" role="status">
          {flash}{" "}
          <button className="inv-flash__dismiss" onClick={() => setFlash(null)} aria-label="Dismiss">
            ×
          </button>
        </p>
      )}

      {composing && canEdit && (
        <div className="content-box inv-form-box">
          <ItemForm mode="create" onCancel={() => setComposing(false)} onSubmit={handleCreate} busy={busy} />
        </div>
      )}

      <div className="table-scroll" style={{ marginTop: "1rem" }}>
        <table className="data-table inv-table">
          <thead>
            <tr>
              <th className="inv-table__pick">
                <input
                  type="checkbox"
                  aria-label="Select all shown"
                  checked={filtered.length > 0 && filtered.every((i) => selected.has(i.id))}
                  onChange={toggleSelectAll}
                />
              </th>
              <th>Serial</th>
              <th>Item</th>
              <th>Category</th>
              <th>Qty</th>
              <th>Condition</th>
              <th>Status</th>
              <th>Holder</th>
              <th>Since</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={10} className="content-block__empty">
                  {items.length === 0 ? "Nothing is tagged yet. Add an item to get its first serial number." : "No items match this filter."}
                </td>
              </tr>
            )}

            {filtered.map((item) =>
              editingId === item.id ? (
                <tr key={item.id}>
                  <td colSpan={10}>
                    <ItemForm
                      mode="edit"
                      initial={item}
                      onCancel={() => setEditingId(null)}
                      onSubmit={(form) => handleUpdate(item.id, form)}
                      busy={busy}
                    />
                  </td>
                </tr>
              ) : (
                <tr key={item.id} className={selected.has(item.id) ? "is-selected" : undefined}>
                  <td className="inv-table__pick">
                    <input
                      type="checkbox"
                      aria-label={`Select ${item.serial}`}
                      checked={selected.has(item.id)}
                      onChange={() => toggleSelected(item.id)}
                    />
                  </td>
                  <td>
                    <Link className="inv-serial" href={`/dashboard/inventory/item/${encodeURIComponent(item.serial)}`}>
                      {item.serial}
                    </Link>
                    {item.serialAssigned && (
                      <span className="inv-serial__tag" title="Assigned by hand rather than auto-numbered">
                        assigned
                      </span>
                    )}
                  </td>
                  <td>
                    {item.name}
                    {item.size && <div className="dash-list__meta">Size {item.size}</div>}
                    {item.sku && <div className="dash-list__meta">SKU {item.sku}</div>}
                  </td>
                  <td>{item.category ?? "—"}</td>
                  <td>{item.quantity}</td>
                  <td>{item.condition ?? "—"}</td>
                  <td>
                    <span className={`reaction-pill${item.status === "checked_out" ? " is-active" : ""}`} style={{ cursor: "default" }}>
                      {item.needsAttentionQuantity ? `${item.availableQuantity} in · ${item.checkedOutQuantity} out · ${item.needsAttentionQuantity} need attention`
                        : item.quantity > 1 ? `${item.availableQuantity} in · ${item.checkedOutQuantity} out`
                        : item.status === "checked_out" ? "Checked out" : "Checked in"}
                    </span>
                    {isLowStock(item) && <div className="dash-list__meta">Low stock</div>}
                  </td>
                  <td>{item.assignedTo ?? (item.checkouts.length > 1 ? "Multiple checkouts" : "—")}</td>
                  <td>
                    {item.statusChangedAt
                      ? new Date(item.statusChangedAt).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })
                      : "—"}
                  </td>
                  <td>
                    <div className="content-box__controls" style={{ flexWrap: "wrap" }}>
                      <button className="icon-btn" title="Show QR code" onClick={() => setQrItem(item)}>
                        <i className="fa-solid fa-qrcode" aria-hidden="true" />
                      </button>
                      {canEdit && (
                        <>
                          {(item.quantity > 1 || item.needsAttentionQuantity > 0) && (
                            <Link className="btn-small" href={`/dashboard/inventory/item/${encodeURIComponent(item.serial)}`}>
                              Manage copies
                            </Link>
                          )}
                          {item.quantity <= 1 && item.checkedOutQuantity > 0 ? (
                            <Link className="btn-small" href={`/dashboard/inventory/item/${encodeURIComponent(item.serial)}`}>
                              Check in
                            </Link>
                          ) : checkoutTargetId === item.id ? (
                            <CheckoutInline
                              busy={busy}
                              roster={roster}
                              available={item.availableQuantity}
                              onCancel={() => setCheckoutTargetId(null)}
                              onConfirm={(recipient, quantity) => void handleCheckout(item.id, recipient, quantity)}
                            />
                          ) : (
                            <button className="btn-small" disabled={busy || item.availableQuantity === 0} onClick={() => setCheckoutTargetId(item.id)}>
                              Check out
                            </button>
                          )}
                          <button
                            className="icon-btn"
                            title="Edit"
                            onClick={() => {
                              setEditingId(item.id);
                              setComposing(false);
                            }}
                          >
                            <i className="fa-solid fa-pen" aria-hidden="true" />
                          </button>
                          <button
                            className="icon-btn icon-btn--danger"
                            title="Delete"
                            disabled={busy}
                            onClick={() => void handleDelete(item)}
                          >
                            <i className="fa-solid fa-trash" aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              )
            )}
          </tbody>
        </table>
      </div>
      </section>

      {qrItem && <QrDialog item={qrItem} onClose={() => setQrItem(null)} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function QrDialog({ item, onClose }: { item: InventoryItemRow; onClose: () => void }) {
  // window is only read in the browser, and this component only ever
  // mounts from a click handler — but the page is server-rendered, so
  // guard anyway rather than crashing the whole route.
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  return (
    <div className="inv-modal" role="dialog" aria-modal="true" aria-label={`QR code for ${item.serial}`} onClick={onClose}>
      <div className="inv-modal__panel" onClick={(e) => e.stopPropagation()}>
        <QrCode value={itemUrl(origin, item.serial)} size={200} />
        <p className="inv-modal__serial">{item.serial}</p>
        <p className="inv-modal__name">{item.name}</p>
        <p className="inv-modal__hint">
          {item.quantity > 1
            ? "Scan the label to open the item and choose how many copies to check in or out."
            : "Any phone camera opens this item. The in-app scanner can check it in or out."}
        </p>
        <div className="content-block__actions">
          <Link
            className="btn-small btn-small--primary"
            href={`/dashboard/inventory/labels?ids=${item.id}`}
            target="_blank"
            rel="noopener"
          >
            <i className="fa-solid fa-print" aria-hidden="true" /> Print label
          </Link>
          <Link className="btn-small" href={`/dashboard/inventory/item/${encodeURIComponent(item.serial)}`}>
            Open item
          </Link>
          <button className="btn-small" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function CheckoutInline({
  onConfirm,
  onCancel,
  busy,
  roster,
  available
}: {
  onConfirm: (recipient: CheckoutRecipient, quantity: number) => void;
  onCancel: () => void;
  busy: boolean;
  roster: CheckoutCadet[];
  available: number;
}) {
  const [recipient, setRecipient] = useState<CheckoutRecipient | null>(null);
  const [quantity, setQuantity] = useState(1);
  const validQuantity = Number.isInteger(quantity) && quantity >= 1 && quantity <= available;
  return (
    <div className="inv-checkout-inline">
      <CheckoutRecipientField roster={roster} value={recipient} onChange={setRecipient} />
      {available > 1 && <label className="form-label">Copies
        <input className="form-input inv-copies-input" type="number" min={1} max={available} value={quantity || ""}
          onChange={(e) => setQuantity(e.target.valueAsNumber || 0)} />
      </label>}
      {validQuantity && <small>{available - quantity} will remain available</small>}
      <button className="btn-small btn-small--primary" disabled={busy || !hasCheckoutRecipient(recipient) || !validQuantity}
        onClick={() => recipient && onConfirm(recipient, quantity)}>
        Confirm
      </button>
      <button className="btn-small" disabled={busy} onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}

function isLowStock(item: InventoryItemRow) {
  return item.lowStockThreshold !== null && item.availableQuantity <= item.lowStockThreshold;
}

function ItemForm({
  mode,
  initial,
  onSubmit,
  onCancel,
  busy
}: {
  mode: "create" | "edit";
  initial?: InventoryItemRow;
  onSubmit: (form: FormState) => void;
  onCancel: () => void;
  busy: boolean;
}) {
  const [form, setForm] = useState<FormState>(() =>
    initial
      ? {
          serial: initial.serial,
          name: initial.name,
          category: initial.category ?? "",
          sku: initial.sku ?? "",
          size: initial.size ?? "",
          howMany: String(initial.quantity),
          lowStockThreshold: initial.lowStockThreshold?.toString() ?? "",
          tagEach: false,
          condition: initial.condition ?? "",
          location: initial.location ?? "",
          assignedTo: initial.assignedTo ?? "",
          notes: initial.notes ?? ""
        }
      : EMPTY_FORM
  );

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const howMany = Math.max(1, Math.trunc(Number(form.howMany) || 1));
  const normalized = normalizeSerial(form.serial);

  // Show the actual run before it is created. Assigning a block of
  // numbers is the moment most likely to go wrong, and the fix is
  // cheapest before the labels are printed and stuck on things.
  const preview =
    mode === "create" && form.tagEach && howMany > 1 && normalized ? expandSerialBase(normalized, Math.min(howMany, 4)) : null;

  return (
    <div className="inv-form">
      <div className="inv-form__grid">
        <label className="inv-form__field inv-form__field--wide">
          <span className="inv-form__label">Item name</span>
          <input className="form-input" placeholder="e.g. Beret, ceremonial rifle" value={form.name} onChange={(e) => set("name", e.target.value)} />
        </label>

        <label className="inv-form__field">
          <span className="inv-form__label">Category</span>
          <input className="form-input" placeholder="Uniform, Equipment…" value={form.category} onChange={(e) => set("category", e.target.value)} />
        </label>

        <label className="inv-form__field">
          <span className="inv-form__label">
            Serial number <span className="inv-form__optional">optional</span>
          </span>
          <input
            className="form-input inv-form__serial"
            placeholder={mode === "create" ? `Auto — ${SERIAL_PREFIX}-000123` : "Serial"}
            value={form.serial}
            onChange={(e) => set("serial", e.target.value)}
            spellCheck={false}
            autoComplete="off"
          />
          <span className="inv-form__hint">
            {mode === "create"
              ? "Leave blank for the next number. Type one to assign a specific tag."
              : "Changing this makes the printed label wrong — reprint it."}
          </span>
        </label>

        <label className="inv-form__field">
          <span className="inv-form__label">{form.tagEach ? "How many items" : "Quantity"}</span>
          <input
            className="form-input"
            type="number"
            min={mode === "create" ? 1 : (initial?.checkedOutQuantity ?? 0) + (initial?.needsAttentionQuantity ?? 0)}
            max={form.tagEach ? 100 : undefined}
            value={form.howMany}
            onChange={(e) => set("howMany", e.target.value)}
          />
        </label>

        <label className="inv-form__field">
          <span className="inv-form__label">Low-stock threshold</span>
          <input className="form-input" type="number" min={0} step={1} placeholder="Optional"
            value={form.lowStockThreshold} onChange={(e) => set("lowStockThreshold", e.target.value)} />
          <span className="inv-form__hint">Flag this item when available copies reach this number or lower.</span>
        </label>

        {mode === "create" && (
          <label className="inv-form__field inv-form__check">
            <input type="checkbox" checked={form.tagEach} onChange={(e) => set("tagEach", e.target.checked)} />
            <span>
              <strong>Tag each one separately</strong>
              <span className="inv-form__hint">
                {form.tagEach
                  ? `Creates ${howMany} row${howMany === 1 ? "" : "s"}, each with its own serial and label.`
                  : "One label for the group. Check copies in or out by quantity, for example Airman ranks."}
              </span>
            </span>
          </label>
        )}

        <label className="inv-form__field">
          <span className="inv-form__label">SKU / model</span>
          <input className="form-input" placeholder="Shared by every copy" value={form.sku} onChange={(e) => set("sku", e.target.value)} />
        </label>

        <label className="inv-form__field">
          <span className="inv-form__label">Size</span>
          <input className="form-input" placeholder="Optional" value={form.size} onChange={(e) => set("size", e.target.value)} />
        </label>

        <label className="inv-form__field">
          <span className="inv-form__label">Condition</span>
          <input className="form-input" placeholder="new / good / worn" value={form.condition} onChange={(e) => set("condition", e.target.value)} />
        </label>

        <label className="inv-form__field">
          <span className="inv-form__label">Storage location</span>
          <input className="form-input" placeholder="Supply room, cage 2" value={form.location} onChange={(e) => set("location", e.target.value)} />
        </label>

        {!initial?.checkedOutQuantity && (
          <label className="inv-form__field">
            <span className="inv-form__label">Currently with</span>
            <input className="form-input" placeholder="Optional" value={form.assignedTo} onChange={(e) => set("assignedTo", e.target.value)} />
          </label>
        )}

        <label className="inv-form__field inv-form__field--full">
          <span className="inv-form__label">Notes</span>
          <textarea className="form-input" rows={2} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
        </label>
      </div>

      {preview && (
        <p className="inv-form__preview">
          Will create{" "}
          {preview.map((serial, i) => (
            <span key={serial}>
              {i > 0 && ", "}
              <code>{serial}</code>
            </span>
          ))}
          {howMany > preview.length ? ` … and ${howMany - preview.length} more` : ""}
        </p>
      )}

      <div className="content-block__actions">
        <button className="btn-small btn-small--primary" disabled={busy || !form.name.trim()} onClick={() => onSubmit(form)}>
          {mode === "create" ? (form.tagEach && howMany > 1 ? `Add ${howMany} items` : "Add item") : "Save"}
        </button>
        <button className="btn-small" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
