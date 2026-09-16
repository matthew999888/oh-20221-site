/* =====================================================================
   Memory work
   ---------------------------------------------------------------------
   The recitations cadets are expected to know by heart — the Honor Code,
   the Core Values, and whatever else the unit adds. The Operations Order
   displays one at a time, with a difficulty control that progressively
   blanks words out.

   Stored as a JSON array on the OpsOrderStatus singleton rather than in
   its own table. It is a short, ordered, hand-maintained list that is
   only ever read and written as a whole, by one page — the shape a
   column fits better than a table, and it keeps the migration to a
   single additive column.

   No imports: used by the Server Action and the browser bundle alike.
===================================================================== */

export type MemoryWorkPiece = {
  id: string;
  /** Heading above the text, e.g. "Cadet Honor Code". */
  title: string;
  /** The line that introduces it, e.g. "The Cadet Honor Code is..." */
  lead: string;
  /** The text cadets recite. */
  body: string;
};

export const MEMORY_WORK_MAX = 12;

/** Only text this file can vouch for verbatim. See SUGGESTIONS below. */
export const DEFAULT_HONOR_CODE_TITLE = "Cadet Honor Code";
export const DEFAULT_HONOR_CODE_LEAD = "The Cadet Honor Code is...";
export const DEFAULT_HONOR_CODE = "I will not lie, cheat, or steal, nor will I tolerate those who do.";

/**
 * Starting templates offered in the editor's "Add" menu.
 *
 * Deliberately short. Longer official recitations — the Airman's Creed,
 * the chain of command — are NOT pre-filled here: the creed would have
 * to be reproduced from memory and the chain of command changes every
 * time someone is promoted, and a training aid that quietly teaches
 * cadets the wrong words is worse than an empty one. Staff add those
 * from the unit's own source, into a blank piece.
 */
export const SUGGESTIONS: { label: string; piece: Omit<MemoryWorkPiece, "id"> }[] = [
  {
    label: "Honor Code",
    piece: { title: DEFAULT_HONOR_CODE_TITLE, lead: DEFAULT_HONOR_CODE_LEAD, body: DEFAULT_HONOR_CODE }
  },
  {
    label: "Core Values",
    piece: {
      title: "Air Force Core Values",
      lead: "The Air Force Core Values are...",
      body: "Integrity first. Service before self. Excellence in all we do."
    }
  },
  {
    label: "Blank",
    piece: { title: "New memory work", lead: "", body: "" }
  }
];

export function newPieceId(): string {
  // Not cryptographic — it only has to be unique inside one array of at
  // most a dozen entries, and stable enough to be a React key.
  return `mw_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * Turn whatever is in the JSON column into a usable list.
 *
 * Defensive because the column is `Json`: Postgres will hold anything
 * that parses, including the shape written by an older version of this
 * file or a hand-edit in a SQL console. Anything unrecognisable is
 * dropped rather than allowed to crash the page the unit projects every
 * morning.
 *
 * `legacy` carries the honorCode/honorCodeTitle/honorCodeLead columns
 * this feature grew out of. When the array is empty — every unit, the
 * first time this ships — the honor code they already customised becomes
 * piece one, so nothing they wrote is lost.
 */
export function normalizeMemoryWork(
  raw: unknown,
  legacy?: { title?: string | null; lead?: string | null; body?: string | null }
): MemoryWorkPiece[] {
  const pieces: MemoryWorkPiece[] = [];

  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const record = entry as Record<string, unknown>;
      const title = asString(record.title).trim();
      const body = asString(record.body).trim();

      // A piece with neither a name nor any text is not a piece.
      if (!title && !body) continue;

      pieces.push({
        id: asString(record.id).trim() || newPieceId(),
        title: title || "Untitled",
        lead: asString(record.lead).trim(),
        body
      });

      if (pieces.length >= MEMORY_WORK_MAX) break;
    }
  }

  if (pieces.length > 0) return pieces;

  return [
    {
      id: newPieceId(),
      title: legacy?.title?.trim() || DEFAULT_HONOR_CODE_TITLE,
      lead: legacy?.lead?.trim() || DEFAULT_HONOR_CODE_LEAD,
      body: legacy?.body?.trim() || DEFAULT_HONOR_CODE
    }
  ];
}

/** Trim and bound a list on its way into the database. */
export function sanitizeMemoryWork(pieces: MemoryWorkPiece[]): MemoryWorkPiece[] {
  return pieces
    .slice(0, MEMORY_WORK_MAX)
    .map((p) => ({
      id: p.id.trim() || newPieceId(),
      title: p.title.trim() || "Untitled",
      lead: p.lead.trim(),
      body: p.body.trim()
    }))
    .filter((p) => p.body || p.title !== "Untitled");
}
