"use client";

import { useMemo } from "react";
import qrcode from "qrcode-generator";

/* =====================================================================
   QR code, rendered as inline SVG
   ---------------------------------------------------------------------
   SVG rather than a canvas or a PNG data URL because these are printed:
   a raster code at 30-up label size either bloats the page or comes out
   of a school laser printer with soft module edges that phones struggle
   to read. Vector modules stay square at any DPI.

   Error correction is fixed at "M". "L" is too fragile for a label that
   will get scuffed in a supply closet, and "H" spends so much of the
   symbol on recovery data that the modules get small enough to hurt at
   label size — M plus a quiet zone is the durable middle.
===================================================================== */

const QUIET_ZONE = 4; // modules; 4 is the QR spec minimum

export default function QrCode({
  value,
  size = 128,
  className,
  title
}: {
  value: string;
  /**
   * Rendered edge length. A number is px; a string is passed straight to
   * the SVG, so the label sheet can hand it "100%" and let the print
   * stylesheet size the code in inches.
   */
  size?: number | string;
  className?: string;
  title?: string;
}) {
  const { path, extent } = useMemo(() => buildQrPath(value), [value]);

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox={`0 0 ${extent} ${extent}`}
      xmlns="http://www.w3.org/2000/svg"
      shapeRendering="crispEdges"
      role="img"
      aria-label={title ?? `QR code for ${value}`}
    >
      {/* Explicit white ground: the dashboard is dark, and a QR code
          inverted against a dark page is unreadable to most scanners. */}
      <rect width={extent} height={extent} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}

/**
 * Exported for the label sheet, which lays out many codes at once and
 * benefits from building the paths in a single pass.
 */
export function buildQrPath(value: string): { path: string; extent: number } {
  const qr = qrcode(0, "M");
  qr.addData(value);
  qr.make();

  const count = qr.getModuleCount();
  const extent = count + QUIET_ZONE * 2;

  // One path for the whole symbol. Emitting a <rect> per dark module
  // would be ~400 elements per code, which a 30-up sheet turns into
  // 12,000 nodes and a print dialog that takes seconds to open.
  let path = "";
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) {
        path += `M${col + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`;
      }
    }
  }

  return { path, extent };
}
