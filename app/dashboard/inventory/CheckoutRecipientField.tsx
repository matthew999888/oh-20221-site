"use client";

import type { CheckoutCadet, CheckoutRecipient } from "@/lib/inventory-recipient";

export default function CheckoutRecipientField({ roster, value, onChange }: {
  roster: CheckoutCadet[];
  value: CheckoutRecipient | null;
  onChange: (recipient: CheckoutRecipient | null) => void;
}) {
  const other = value && "holder" in value ? value : null;
  const selected = value && "rosterEntryId" in value ? value.rosterEntryId : other ? "other" : "";

  return (
    <div className="inv-checkout-recipient">
      <label className="form-label">
        Checking out to
        <select className="form-input" value={selected} onChange={(event) => {
          const choice = event.target.value;
          onChange(choice === "other" ? { holder: "" } : choice ? { rosterEntryId: choice } : null);
        }}>
          <option value="">Select a cadet</option>
          {roster.map(({ id, name, flight, grade }) => (
            <option key={id} value={id}>
              {name}{flight ? ` · ${flight}` : ""}{grade ? ` · Grade ${grade}` : ""}
            </option>
          ))}
          <option value="other">Other person, flight, or team</option>
        </select>
      </label>
      {other && (
        <label className="form-label">
          Recipient name
          <input className="form-input" value={other.holder} onChange={(event) => onChange({ holder: event.target.value })} />
        </label>
      )}
    </div>
  );
}
