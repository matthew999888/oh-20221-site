"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/permissions-server";
import { logActivity } from "@/lib/activity-log";
import { parseDollarsToCents } from "@/lib/money";

export type FinanceRequestInput = {
  cadetName: string;
  department: string;
  item: string;
  /** As typed — parsed and validated here, not trusted from the client. */
  quantity: string;
  /** As typed, in dollars. Blank is allowed; Finance can price it. */
  costPerItem: string;
  intendedUse: string;
};

export type FinanceRequestRow = {
  id: string;
  cadetName: string;
  department: string | null;
  item: string;
  quantity: number;
  costPerItemCents: number | null;
  intendedUse: string;
  createdAt: string;
};

/**
 * Validation failures come back as values rather than thrown errors: a
 * cadet leaving the item blank is an expected outcome of a form, not an
 * exception, and a thrown message gets redacted to "an error occurred"
 * in the production build — which tells them nothing about which field
 * to fix.
 */
export type SubmitResult =
  | { ok: true; request: FinanceRequestRow }
  | { ok: false; errors: Partial<Record<keyof FinanceRequestInput, string>> };

/** Matches the unit's paper form: cost and department are optional. */
function validate(data: FinanceRequestInput) {
  const errors: Partial<Record<keyof FinanceRequestInput, string>> = {};

  if (!data.item.trim()) errors.item = "Say what the item is.";

  const quantity = Number(data.quantity.trim());
  if (!data.quantity.trim()) {
    errors.quantity = "Say how many.";
  } else if (!Number.isFinite(quantity) || quantity < 1 || !Number.isInteger(quantity)) {
    errors.quantity = "Enter a whole number, 1 or more.";
  } else if (quantity > 100000) {
    errors.quantity = "That is more than the unit can order at once.";
  }

  if (!data.intendedUse.trim()) errors.intendedUse = "Explain what it is for.";

  // Distinguish "left blank" (fine) from "typed something unparseable"
  // (not fine). Both yield null from the parser, so the raw string is
  // what tells them apart.
  const typedACost = data.costPerItem.trim().length > 0;
  const cents = parseDollarsToCents(data.costPerItem);
  if (typedACost && cents === null) errors.costPerItem = "Enter a dollar amount, like 19.99.";

  return { errors, quantity, cents };
}

export async function submitFinanceRequest(data: FinanceRequestInput): Promise<SubmitResult> {
  // "cadet-forms" at view is the same gate the other staff forms use:
  // any approved cadet may file a request. Reading the queue is a
  // separate, narrower permission ("finance-requests").
  const session = await requirePagePermission("cadet-forms", "view");

  const { errors, quantity, cents } = validate(data);
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const created = await prisma.financeRequest.create({
    data: {
      requesterId: session.user.id,
      // Falls back to the account name so a request is never anonymous,
      // even if the cadet clears the field.
      cadetName: data.cadetName.trim() || session.user.name || "Unknown cadet",
      department: data.department.trim() || null,
      item: data.item.trim(),
      quantity,
      costPerItemCents: cents,
      intendedUse: data.intendedUse.trim()
    }
  });

  await logActivity(session.user.id, "finance-request.submitted", "FinanceRequest", created.id, {
    item: created.item,
    quantity: created.quantity
  });

  revalidatePath("/dashboard/forms/finance-request");
  revalidatePath("/dashboard/finance-requests");

  return {
    ok: true,
    request: {
      id: created.id,
      cadetName: created.cadetName,
      department: created.department,
      item: created.item,
      quantity: created.quantity,
      costPerItemCents: created.costPerItemCents,
      intendedUse: created.intendedUse,
      createdAt: created.createdAt.toISOString()
    }
  };
}

/**
 * Withdraw a request. Scoped with deleteMany + requesterId rather than
 * delete-by-id so a guessed id cannot remove someone else's request —
 * the where clause simply matches nothing.
 */
export async function withdrawFinanceRequest(id: string) {
  const session = await requirePagePermission("cadet-forms", "view");
  const { count } = await prisma.financeRequest.deleteMany({ where: { id, requesterId: session.user.id } });

  if (count > 0) {
    await logActivity(session.user.id, "finance-request.withdrawn", "FinanceRequest", id);
    revalidatePath("/dashboard/forms/finance-request");
    revalidatePath("/dashboard/finance-requests");
  }
}
