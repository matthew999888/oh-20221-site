"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import QrCode from "../QrCode";
import type { InventoryItemRow } from "../types";
import { itemUrl } from "@/lib/serial";
// Route-scoped: see the header of labels.css for why @page lives there
// and not in globals.css.
import "./labels.css";

/* =====================================================================
   Label sheet
   ---------------------------------------------------------------------
   Laid out in inches against real label stock, not in pixels: these come
   out of a school laser printer onto sheets somebody already bought, and
   a grid that is close-but-not-exact prints every code half onto the
   next label.

   Printed through the browser rather than jsPDF (which the forms in this
   app use) because a QR code is the one thing on the page that must stay
   vector at 100% scale. jsPDF would mean rasterising each code or
   hand-writing ~400 filled rects per item into the PDF; the browser
   already prints inline SVG at the printer's own DPI.
===================================================================== */

type Preset = {
  id: string;
  name: string;
  detail: string;
  /** Columns across the sheet. */
  columns: number;
  /** Label box, in inches. */
  width: number;
  height: number;
  /** Sheet margins, in inches. */
  marginTop: number;
  marginSide: number;
  /** Gap between columns/rows, in inches. */
  gapX: number;
  gapY: number;
  /** QR edge length, in inches. */
  qr: number;
  compact?: boolean;
};

const PRESETS: Preset[] = [
  {
    id: "5160",
    name: "Avery 5160",
    detail: '30 per sheet · 2⅝" × 1"',
    columns: 3,
    width: 2.625,
    height: 1,
    marginTop: 0.5,
    marginSide: 0.1875,
    gapX: 0.125,
    gapY: 0,
    qr: 0.8,
    compact: true
  },
  {
    id: "5163",
    name: "Avery 5163",
    detail: '10 per sheet · 4" × 2"',
    columns: 2,
    width: 4,
    height: 2,
    marginTop: 0.5,
    marginSide: 0.15625,
    gapX: 0.1875,
    gapY: 0,
    qr: 1.6
  },
  {
    id: "plain",
    name: "Plain paper",
    detail: "12 per sheet · cut out",
    columns: 3,
    width: 2.5,
    height: 2.4,
    marginTop: 0.5,
    marginSide: 0.4,
    gapX: 0.15,
    gapY: 0.15,
    qr: 1.5
  }
];

export default function LabelSheetClient({ items, truncated }: {
  items: Pick<InventoryItemRow, "id" | "serial" | "name" | "category">[];
  truncated: boolean;
}) {
  const [presetId, setPresetId] = useState(PRESETS[0].id);
  const [showName, setShowName] = useState(true);
  const [origin, setOrigin] = useState("");

  // Absolute URLs so a phone's stock camera app can follow the code.
  // Only the browser knows the origin, so labels render one paint late
  // rather than being baked wrong at build time.
  useEffect(() => setOrigin(window.location.origin), []);

  const preset = useMemo(() => PRESETS.find((p) => p.id === presetId) ?? PRESETS[0], [presetId]);

  const style = {
    "--label-w": `${preset.width}in`,
    "--label-h": `${preset.height}in`,
    "--label-cols": preset.columns,
    "--label-gap-x": `${preset.gapX}in`,
    "--label-gap-y": `${preset.gapY}in`,
    "--label-margin-top": `${preset.marginTop}in`,
    "--label-margin-side": `${preset.marginSide}in`,
    "--label-qr": `${preset.qr}in`
  } as React.CSSProperties;

  return (
    <div className="dash-page">
      <div className="print-toolbar no-print">
        <div>
          <h1 className="dash-page__title">Print labels</h1>
          <p className="dash-page__subtitle">
            {items.length} label{items.length === 1 ? "" : "s"}
            {truncated ? " (capped — select fewer items to print the rest)" : ""}. Print at 100% scale with page scaling off,
            or the grid will drift.
          </p>
        </div>

        <div className="print-toolbar__controls">
          <label className="print-toolbar__field">
            <span>Label stock</span>
            <select className="form-input" value={presetId} onChange={(e) => setPresetId(e.target.value)}>
              {PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {p.detail}
                </option>
              ))}
            </select>
          </label>

          <label className="print-toolbar__check">
            <input type="checkbox" checked={showName} onChange={(e) => setShowName(e.target.checked)} />
            <span>Include item name</span>
          </label>

          <button className="btn-small btn-small--primary" onClick={() => window.print()} disabled={items.length === 0}>
            <i className="fa-solid fa-print" aria-hidden="true" /> Print
          </button>
          <Link className="btn-small" href="/dashboard/inventory">
            Back
          </Link>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="content-block__empty">
          Nothing selected. Tick some items on the logistics page, or{" "}
          <Link href="/dashboard/inventory/labels?all=1">print every label</Link>.
        </p>
      ) : (
        <div className={`label-sheet print-flow${preset.compact ? " label-sheet--compact" : ""}`} style={style}>
          {items.map((item) => (
            <div key={item.id} className="label">
              <div className="label__qr">{origin && <QrCode value={itemUrl(origin, item.serial)} size="100%" />}</div>
              <div className="label__text">
                <span className="label__serial">{item.serial}</span>
                {showName && <span className="label__name">{item.name}</span>}
                {showName && !preset.compact && item.category && <span className="label__meta">{item.category}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
