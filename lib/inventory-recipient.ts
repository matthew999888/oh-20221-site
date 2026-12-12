export type CheckoutRecipient = { rosterEntryId: string } | { holder: string };

export type CheckoutCadet = { id: string; name: string; flight: string | null; grade: number | null };

export function hasCheckoutRecipient(recipient: CheckoutRecipient | null) {
  return Boolean(recipient && ("rosterEntryId" in recipient ? recipient.rosterEntryId : recipient.holder.trim()));
}
