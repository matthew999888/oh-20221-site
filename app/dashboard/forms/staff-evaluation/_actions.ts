"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertPagePermission } from "@/lib/permissions-server";
import { canEdit } from "@/lib/permissions";
import { logActivity } from "@/lib/activity-log";
import { removeStaffEvaluation, sendStaffEvaluation, submitStaffEvaluation } from "@/lib/staff-evaluation-workflow";
import { CRITERIA, SCALE } from "./evaluation-criteria";

const formPath = "/dashboard/forms/staff-evaluation";

export type EvaluationInput = {
  rosterEntryId?: string;
  cadetName: string;
  cadetRank: string;
  cadetFlight: string;
  evalDate: string;
  readiness: "ready" | "not-ready" | "";
  ratings: Record<string, number | null>;
  comments: Record<string, string>;
};

export async function submitEvaluation(data: EvaluationInput) {
  const { user } = await assertPagePermission("cadet-forms", "view");
  const evalDate = new Date(data.evalDate);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.evalDate) || !Number.isFinite(evalDate.getTime()) ||
      evalDate.toISOString().slice(0, 10) !== data.evalDate) {
    return { error: "Enter a valid evaluation date." };
  }

  const maySelectRoster = canEdit(user.roles, "flight-evaluation");
  const cadet = maySelectRoster && data.rosterEntryId
    ? await prisma.rosterEntry.findFirst({ where: { id: data.rosterEntryId, active: true } })
    : null;
  if (maySelectRoster && !cadet) return { error: "Select the cadet from the roster." };
  if (!cadet && !data.cadetName.trim()) return { error: "Enter the cadet’s name." };
  if (!["ready", "not-ready", ""].includes(data.readiness)) return { error: "Choose a valid readiness option." };

  const ratings: Record<string, number | null> = {};
  const comments: Record<string, string> = {};
  let totalScore = 0;
  for (const { id } of CRITERIA) {
    const rating = data.ratings[id] ?? null;
    const comment = data.comments[id]?.trim() ?? "";
    if (rating !== null && !SCALE.some((option) => option.value === rating)) return { error: "Choose a valid rating." };
    if ((rating === 2 || rating === 10) && !comment) {
      return { error: "Add a comment for each Poor or Outstanding rating." };
    }
    ratings[id] = rating;
    comments[id] = comment;
    totalScore += rating ?? 0;
  }

  const evaluation = await submitStaffEvaluation({
    rosterEntryId: cadet?.id,
    cadetName: cadet ? `${cadet.lastName}, ${cadet.firstName}` : data.cadetName.trim(),
    cadetRank: (cadet ? cadet.rank : data.cadetRank.trim()) || null,
    cadetFlight: (cadet ? cadet.flight : data.cadetFlight.trim()) || null,
    evalDate,
    readiness: data.readiness || null,
    ratings,
    comments,
    totalScore
  }, user);
  if ("error" in evaluation) return { error: evaluation.error };
  await logActivity(user.id, "staff-evaluation.submitted", "StaffEvaluation", evaluation.id);
  revalidatePath(formPath);
  revalidatePath("/dashboard/forms/review");
  revalidatePath("/dashboard/promotions/tracker");
  return { saved: true };
}

export async function sendEvaluation(id: string, rosterEntryId?: string, reviewExisting = false) {
  const { user } = await assertPagePermission("flight-evaluation", "edit");
  const result = await sendStaffEvaluation(id, rosterEntryId, reviewExisting, user);
  if (result.changed) {
    await logActivity(user.id, "staff-evaluation.sent", "StaffEvaluation", id);
    revalidatePath(formPath);
    revalidatePath("/dashboard/promotions/tracker");
  }
  return result;
}

export async function deleteEvaluation(id: string) {
  const { user } = await assertPagePermission("cadet-forms", "view");
  if (!(await removeStaffEvaluation(id, user))) {
    return { error: "Only Personnel or an administrator can delete a submitted evaluation." };
  }
  await logActivity(user.id, "staff-evaluation.deleted", "StaffEvaluation", id);
  revalidatePath(formPath);
  revalidatePath("/dashboard/forms/review");
  revalidatePath("/dashboard/promotions/tracker");
  return { removed: true };
}
