/* =====================================================================
   Inventory serial numbers (asset tags)
   ---------------------------------------------------------------------
   One serial identifies one physical thing: a specific beret, a specific
   drill rifle, a specific set of blues. It is printed on the item's QR
   label and is what the in-app scanner resolves.

   Format: PREFIX-NNNNNN  e.g. OH20221-000042

   Auto-assigned numbers come from the Postgres sequence
   `inventory_serial_seq` (see the 20260909000000_inventory_serials
   migration) — never from MAX()+1, which races.

   Hand-assigned numbers are deliberately looser: supply inherits tags
   from AFJROTC HQ, from a manufacturer's plate, or from whatever the
   last custodian wrote on the rifle in paint pen. Those need to go in
   as-is, so anything printable and reasonably short is accepted.

   No imports, no server-only APIs — this file is used by both the
   Server Actions and the browser bundle.
===================================================================== */

/** Unit designation. Auto-assigned serials are namespaced under it. */
export const SERIAL_PREFIX = "OH20221";

/** Digits in the numeric half of an auto-assigned serial. */
export const SERIAL_DIGITS = 6;

/** Longest serial we will store. Keeps labels legible at 30-up. */
export const SERIAL_MAX_LENGTH = 32;

/**
 * The path a QR label points at. Kept in one place so the scanner's
 * parser and the label generator can never drift apart.
 */
export const ITEM_PATH_PREFIX = "/dashboard/inventory/item/";

/** Render a sequence value as a serial. */
export function formatAutoSerial(n: number): string {
  return `${SERIAL_PREFIX}-${String(n).padStart(SERIAL_DIGITS, "0")}`;
}

/**
 * Canonical form for anything typed or scanned: upper-cased, trimmed,
 * inner whitespace folded to a hyphen, and characters that would break a
 * URL segment or a barcode font dropped.
 *
 * Deliberately NOT reversible — two people entering "rifle 12" and
 * "RIFLE-12" mean the same tag and should collide on the unique index
 * rather than quietly become two items.
 */
export function normalizeSerial(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "-")
    .replace(/[^A-Z0-9._-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, SERIAL_MAX_LENGTH);
}

/**
 * Validity of an already-normalized serial. The floor of 2 characters
 * exists so a slip of the hand ("A") cannot claim a tag; the ceiling is
 * what fits on a 2⅝" label.
 */
export function isValidSerial(serial: string): boolean {
  return /^[A-Z0-9][A-Z0-9._-]{0,30}[A-Z0-9]$/.test(serial) && serial.length <= SERIAL_MAX_LENGTH;
}

/** True when `serial` looks like one this app handed out. */
export function isAutoSerial(serial: string): boolean {
  return new RegExp(`^${SERIAL_PREFIX}-\\d{${SERIAL_DIGITS}}$`).test(serial);
}

/**
 * Human-readable reason a serial was rejected, or null when it is fine.
 * Returned to the form so the cadet is told what to fix instead of
 * getting a raw unique-constraint error out of Postgres.
 */
export function serialProblem(raw: string): string | null {
  const normalized = normalizeSerial(raw);
  if (!normalized) return "Enter a serial number, or leave it blank to have one assigned.";
  if (normalized.length < 2) return "A serial number needs at least 2 characters.";
  if (!isValidSerial(normalized)) {
    return "Serial numbers can use letters, numbers, hyphens, dots and underscores only.";
  }
  return null;
}

/**
 * Number a batch from a hand-assigned starting serial.
 *
 * Supply almost never assigns one number by hand — they assign a run:
 * twelve drill rifles come in and get RIFLE-01 through RIFLE-12. So a
 * starting serial whose tail is numeric counts up from there, keeping
 * the original zero-padding ("01" -> "02", not "2"). Anything else gets
 * a "-1", "-2" suffix, which is at least unambiguous.
 *
 * Pure and total: callers still have to check the results against the
 * unique index, because a number in the middle of the run may already
 * be on a shelf somewhere.
 */
export function expandSerialBase(base: string, count: number): string[] {
  const normalized = normalizeSerial(base);
  if (count <= 1) return [normalized];

  const tail = normalized.match(/^(.*?)(\d+)$/);

  if (tail) {
    const [, stem, digits] = tail;
    const start = Number(digits);
    const width = digits.length;
    return Array.from({ length: count }, (_, i) => {
      const next = String(start + i);
      // Only keep the original padding while the run still fits inside
      // it. RIFLE-08 + 5 has to be allowed to reach RIFLE-12.
      return `${stem}${next.length >= width ? next : next.padStart(width, "0")}`;
    });
  }

  return Array.from({ length: count }, (_, i) => `${normalized}-${i + 1}`);
}

/** Absolute URL a QR label encodes for `serial`. */
export function itemUrl(origin: string, serial: string): string {
  return `${origin.replace(/\/+$/, "")}${ITEM_PATH_PREFIX}${encodeURIComponent(serial)}`;
}

/**
 * Pull a serial out of whatever a scan produced.
 *
 * Labels printed by this app encode a full URL so that a cadet's stock
 * camera app opens the item page directly. But scanners in the wild also
 * hand back a bare serial (a keyboard-wedge barcode gun), a URL from an
 * older label, or the serial with a stray newline. All of those should
 * resolve to the same item, so this normalizes them into one thing.
 *
 * Returns null when there is nothing usable — the caller shows "that
 * code isn't one of ours" rather than searching for garbage.
 */
export function serialFromScan(text: string): string | null {
  const raw = text.trim();
  if (!raw) return null;

  // A URL from one of our labels — take the last path segment.
  const pathMatch = raw.match(/\/dashboard\/inventory\/item\/([^/?#\s]+)/i);
  if (pathMatch) {
    const decoded = safeDecode(pathMatch[1]);
    const serial = normalizeSerial(decoded);
    return isValidSerial(serial) ? serial : null;
  }

  // ?serial= / #serial=, in case a label was ever generated that way.
  const queryMatch = raw.match(/[?&#]serial=([^&#\s]+)/i);
  if (queryMatch) {
    const serial = normalizeSerial(safeDecode(queryMatch[1]));
    return isValidSerial(serial) ? serial : null;
  }

  // Some other site's QR code. Don't guess at it.
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) return null;

  const serial = normalizeSerial(raw);
  return isValidSerial(serial) ? serial : null;
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
