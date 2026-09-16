/* =====================================================================
   Money
   ---------------------------------------------------------------------
   Cents in the database, dollars in the UI, and one place that converts
   between them.

   Floats are not used anywhere in this path. In JavaScript `7 * 19.99`
   is 139.92999999999998 and `11 * 4.35` is 47.849999999999994 — and a
   purchase request that reads "$139.92999999999998" is the kind of thing
   a cadet ends up explaining to an instructor. Integer cents multiply
   and add exactly.

   (Not every case misbehaves — `3 * 19.99` is exactly 59.97 — which is
   the trap: it looks fine until the one quantity that isn't.)

   No imports — usable from Server Actions and the browser bundle alike.
===================================================================== */

/**
 * Parse what someone typed into a dollar field.
 *
 * Accepts "19.99", "$19.99", "1,299", " 19.9 ", "19." — cadets type all
 * of these. Returns null for blank (the field is optional) and for
 * anything that isn't a number, so the caller can tell "not given" from
 * "given as zero"; a free item priced at 0 is a real answer.
 */
export function parseDollarsToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  if (!/^\d*\.?\d*$/.test(cleaned) || cleaned === ".") return null;

  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) return null;

  // Round rather than truncate: "19.999" typed by hand should become
  // $20.00, not $19.99.
  return Math.round(value * 100);
}

/** "1999" -> "$19.99". */
export function formatCents(cents: number): string {
  return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(cents / 100);
}

/** Cents for a whole line, or null when the unit price is unknown. */
export function lineTotalCents(quantity: number, costPerItemCents: number | null): number | null {
  if (costPerItemCents === null || !Number.isFinite(quantity)) return null;
  return costPerItemCents * Math.max(0, Math.trunc(quantity));
}
