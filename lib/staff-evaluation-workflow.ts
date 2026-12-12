import type { Prisma } from "@prisma/client";
import { canEdit, canView } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export function managesAllStaffEvaluations(roles: string[]) {
  return roles.includes("admin") || roles.includes("personnel-officer");
}

export function visibleStaffEvaluations(userId: string, roles: string[]): Prisma.StaffEvaluationWhereInput {
  const active = { deletedAt: null };
  if (managesAllStaffEvaluations(roles) || canView(roles, "staff-forms-review")) return active;
  if (canView(roles, "promotion-tracker")) {
    return { ...active, OR: [{ evaluatorId: userId }, { sentToPersonnelAt: { not: null } }] };
  }
  return { ...active, evaluatorId: userId };
}

export function editableStaffEvaluations(userId: string, roles: string[]): Prisma.StaffEvaluationWhereInput {
  return managesAllStaffEvaluations(roles) ? {} : { evaluatorId: userId };
}

type HandoffResult =
  | { sent: true; changed: boolean; error?: never; canLinkExisting?: never }
  | { error: string; canLinkExisting?: boolean; sent?: never; changed?: never };

type Actor = { id: string; roles: string[] };

class HandoffError extends Error {}

export async function submitStaffEvaluation(data: Prisma.StaffEvaluationUncheckedCreateInput, actor: Actor) {
  const canMatchRoster = canEdit(actor.roles, "flight-evaluation");
  try {
    return await prisma.$transaction(async (tx) => {
      const evaluation = await tx.staffEvaluation.create({
        data: { ...data, evaluatorId: actor.id, sentToPersonnelAt: canMatchRoster ? null : new Date() }
      });
      if (canMatchRoster) {
        const result = await handoffStaffEvaluation(tx, evaluation.id, undefined, false, actor);
        if (result.error) throw new HandoffError(result.error);
      }
      return { id: evaluation.id };
    });
  } catch (error) {
    if (error instanceof HandoffError) return { error: error.message };
    throw error;
  }
}

export async function sendStaffEvaluation(
  id: string,
  rosterEntryId: string | undefined,
  reviewExisting: boolean,
  actor: Actor
): Promise<HandoffResult> {
  if (!canEdit(actor.roles, "flight-evaluation")) return { error: "You cannot send promotion evaluations." };

  return prisma.$transaction((tx) => handoffStaffEvaluation(tx, id, rosterEntryId, reviewExisting, actor));
}

async function handoffStaffEvaluation(
  tx: Prisma.TransactionClient,
  id: string,
  rosterEntryId: string | undefined,
  reviewExisting: boolean,
  actor: Actor
): Promise<HandoffResult> {
  await tx.$queryRaw`SELECT id FROM "StaffEvaluation" WHERE id = ${id} FOR UPDATE`;
  const evaluation = await tx.staffEvaluation.findFirst({
    where: { id, deletedAt: null, ...editableStaffEvaluations(actor.id, actor.roles) }
  });
  if (!evaluation) return { error: "This evaluation is no longer available." };
  if (evaluation.sentToPersonnelAt && evaluation.flightEvaluationCadetId) return { sent: true, changed: false };
  if (evaluation.sentToPersonnelAt && !managesAllStaffEvaluations(actor.roles)) {
    return { error: "Personnel must confirm the roster match for a submitted evaluation." };
  }

  const savedCadet = evaluation.rosterEntryId
    ? await tx.rosterEntry.findFirst({ where: { id: evaluation.rosterEntryId, active: true }, select: { id: true } })
    : null;
  const cadetId = savedCadet?.id ?? rosterEntryId;
  if (!cadetId) return { error: "Select the matching cadet from the roster first." };

  // Serialize handoffs for the same cadet, including requests for two different forms.
  await tx.$queryRaw`SELECT id FROM "RosterEntry" WHERE id = ${cadetId} FOR NO KEY UPDATE`;
  const cadet = await tx.rosterEntry.findFirst({ where: { id: cadetId, active: true } });
  if (!cadet) return { error: "Choose an active cadet from the roster." };

  const ready = evaluation.readiness === "ready";
  const existing = await tx.flightEvaluationCadet.findMany({
    where: {
      rosterEntryId: cadetId,
      flightEvaluation: { evaluatedOn: evaluation.evalDate, sentToPersonnelAt: { not: null } },
      OR: [{ staffEvaluation: null }, { staffEvaluation: { is: { deletedAt: null } } }]
    },
    select: {
      id: true,
      readyForPromotion: true,
      staffEvaluation: { select: { id: true } },
      flightEvaluation: { select: { sentToPersonnelAt: true } }
    },
    take: 2
  });

  let rowId: string;
  let sentAt = evaluation.sentToPersonnelAt ?? new Date();
  if (existing.length) {
    const [match] = existing;
    if (existing.length !== 1 || match.staffEvaluation || match.readyForPromotion !== ready) {
      return { error: "An evaluation for this cadet and date is already with Personnel. Review the existing record before sending another." };
    }
    if (!reviewExisting) {
      return { canLinkExisting: true, error: "A flight evaluation for this cadet and date is already with Personnel. Confirm that both forms refer to the same evaluation to link them." };
    }
    rowId = match.id;
    sentAt = match.flightEvaluation.sentToPersonnelAt ?? sentAt;
  } else {
    const handoff = await tx.flightEvaluation.create({
      data: {
        flight: cadet.flight || evaluation.cadetFlight || "Unassigned",
        evaluatedOn: evaluation.evalDate,
        submittedById: evaluation.evaluatorId,
        sentToPersonnelAt: sentAt,
        cadets: { create: { rosterEntryId: cadetId, readyForPromotion: ready } }
      },
      select: { cadets: { select: { id: true } } }
    });
    rowId = handoff.cadets[0].id;
  }

  await tx.staffEvaluation.update({
    where: { id },
    data: { rosterEntryId: cadetId, flightEvaluationCadetId: rowId, sentToPersonnelAt: sentAt }
  });
  return { sent: true, changed: true };
}

export async function removeStaffEvaluation(id: string, actor: Actor) {
  const scope = managesAllStaffEvaluations(actor.roles) ? {} : { evaluatorId: actor.id, sentToPersonnelAt: null };
  const removed = await prisma.staffEvaluation.updateMany({
    where: { id, deletedAt: null, ...scope },
    data: { deletedAt: new Date() }
  });
  return removed.count === 1;
}
