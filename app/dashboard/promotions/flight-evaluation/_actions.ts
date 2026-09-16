"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertPagePermission } from "@/lib/permissions-server";
import { logActivity } from "@/lib/activity-log";
import { parseReasonIds } from "@/lib/promotion-reasons";

export type FlightEvalCadetInput = {
  rosterEntryId: string;
  readyForPromotion: boolean;
  reasons: string[];
  note: string;
};

export type FlightEvalInput = {
  flight: string;
  evaluatedOn: string; // yyyy-mm-dd
  instructorNote: string;
  cadets: FlightEvalCadetInput[];
};

function revalidateAll() {
  revalidatePath("/dashboard/promotions/flight-evaluation");
  revalidatePath("/dashboard/promotions/tracker");
}

/**
 * Rows are stored for every cadet the commander looked at, not only the
 * ones marked ready — see the FlightEvaluationCadet comment in the
 * schema. `reasons` is filtered through parseReasonIds so a stale client
 * can never write an id the reader would render as a raw slug.
 */
function cadetRows(cadets: FlightEvalCadetInput[]) {
  return cadets.map((c) => ({
    rosterEntryId: c.rosterEntryId,
    readyForPromotion: c.readyForPromotion,
    reasons: parseReasonIds(c.reasons),
    note: c.note.trim() || null
  }));
}

export async function createFlightEvaluation(data: FlightEvalInput) {
  const session = await assertPagePermission("flight-evaluation", "edit");

  const evaluation = await prisma.flightEvaluation.create({
    data: {
      flight: data.flight.trim() || "Unassigned",
      evaluatedOn: new Date(data.evaluatedOn),
      instructorNote: data.instructorNote.trim() || null,
      submittedById: session.user.id,
      cadets: { create: cadetRows(data.cadets) }
    }
  });

  await logActivity(session.user.id, "flight-evaluation.created", "FlightEvaluation", evaluation.id, {
    flight: evaluation.flight,
    readyCount: data.cadets.filter((c) => c.readyForPromotion).length
  });
  revalidateAll();
  return evaluation.id;
}

export async function updateFlightEvaluation(id: string, data: FlightEvalInput) {
  const session = await assertPagePermission("flight-evaluation", "edit");

  const existing = await prisma.flightEvaluation.findUnique({ where: { id }, select: { sentToPersonnelAt: true } });
  if (!existing) throw new Error("That flight evaluation no longer exists.");
  // Once it is with Personnel it is a filed document, not a draft. Let a
  // commander who needs a change ask Personnel rather than silently
  // editing paperwork that has already been acted on.
  if (existing.sentToPersonnelAt) {
    throw new Error("This evaluation has already been sent to Personnel and can no longer be edited.");
  }

  await prisma.flightEvaluationCadet.deleteMany({ where: { flightEvaluationId: id } });
  await prisma.flightEvaluation.update({
    where: { id },
    data: {
      flight: data.flight.trim() || "Unassigned",
      evaluatedOn: new Date(data.evaluatedOn),
      instructorNote: data.instructorNote.trim() || null,
      cadets: { create: cadetRows(data.cadets) }
    }
  });

  await logActivity(session.user.id, "flight-evaluation.updated", "FlightEvaluation", id);
  revalidateAll();
}

/**
 * Step 1 -> step 2 handoff. Marking it sent is what puts the form in the
 * Personnel Officer's queue on the tracker; no promotion cases are
 * opened here, because deciding who actually gets tested is Personnel's
 * call, not the commander's.
 */
export async function sendToPersonnel(id: string) {
  const session = await assertPagePermission("flight-evaluation", "edit");

  const updated = await prisma.flightEvaluation.update({
    where: { id },
    data: { sentToPersonnelAt: new Date() },
    include: { cadets: true }
  });

  await logActivity(session.user.id, "flight-evaluation.sent", "FlightEvaluation", id, {
    flight: updated.flight,
    readyCount: updated.cadets.filter((c) => c.readyForPromotion).length
  });
  revalidateAll();
}

export async function deleteFlightEvaluation(id: string) {
  const session = await assertPagePermission("flight-evaluation", "edit");

  const existing = await prisma.flightEvaluation.findUnique({ where: { id }, select: { sentToPersonnelAt: true } });
  if (existing?.sentToPersonnelAt) {
    throw new Error("This evaluation has already been sent to Personnel and can no longer be deleted.");
  }

  await prisma.flightEvaluation.delete({ where: { id } });
  await logActivity(session.user.id, "flight-evaluation.deleted", "FlightEvaluation", id);
  revalidateAll();
}
