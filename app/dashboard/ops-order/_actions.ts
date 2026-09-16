"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { assertPagePermission } from "@/lib/permissions-server";
import { logActivity } from "@/lib/activity-log";
import { sanitizeMemoryWork, type MemoryWorkPiece } from "@/lib/memory-work";

export type OpsOrderStatusInput = {
  uniformOfTheDay: string;
  ptDay: string;
  ptDetails: string;
  memoryWork: MemoryWorkPiece[];
};

export async function updateOpsOrderStatus(data: OpsOrderStatusInput) {
  const session = await assertPagePermission("ops-order", "edit");

  const pieces = sanitizeMemoryWork(data.memoryWork);
  const [first] = pieces;

  const fields = {
    uniformOfTheDay: data.uniformOfTheDay.trim() || null,
    ptDay: data.ptDay.trim() || null,
    ptDetails: data.ptDetails.trim() || null,
    memoryWork: pieces as unknown as Prisma.InputJsonValue,
    // The original single-recitation columns are mirrored from the first
    // piece rather than left to rot. They are what a rollback to the
    // previous deploy reads, and what normalizeMemoryWork falls back to
    // if the JSON is ever lost.
    honorCode: first?.body ?? null,
    honorCodeTitle: first?.title ?? null,
    honorCodeLead: first?.lead ?? null,
    updatedBy: session.user.id
  };

  const status = await prisma.opsOrderStatus.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", ...fields },
    update: fields
  });

  await logActivity(session.user.id, "ops-order-status.updated", "OpsOrderStatus", status.id, {
    memoryWorkCount: pieces.length
  });
  revalidatePath("/dashboard/ops-order");
  return status;
}
