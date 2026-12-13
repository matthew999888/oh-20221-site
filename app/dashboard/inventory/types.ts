/**
 * The row shape shared between the Server Actions, the page, the label
 * sheet and the scanner.
 *
 * Lives outside _actions.ts because a "use server" module may only
 * export async functions — a type re-exported from there is erased at
 * runtime but still trips the compiler check in some configurations, and
 * the label sheet imports this without wanting the actions at all.
 *
 * Dates arrive pre-serialized; the client formats them for display.
 */
export type InventoryItemRow = {
  id: string;
  serial: string;
  /** true when a person typed this number in, false when it came from the sequence. */
  serialAssigned: boolean;
  name: string;
  category: string | null;
  sku: string | null;
  quantity: number;
  checkedOutQuantity: number;
  availableQuantity: number;
  needsAttentionQuantity: number;
  lowStockThreshold: number | null;
  size: string | null;
  checkouts: { id: string | null; holder: string | null; rosterEntryId: string | null; quantity: number; checkedOutAt: string | null }[];
  condition: string | null;
  status: string;
  statusChangedAt: string | null;
  location: string | null;
  assignedTo: string | null;
  notes: string | null;
};

export type InventoryHandoff = {
  issuedAt: string;
  issuedBy: string;
  items: { name: string; serial: string; size: string | null; holder: string | null; quantity: number }[];
};
