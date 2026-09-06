"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertPagePermission, PermissionError } from "@/lib/permissions-server";
import { logActivity } from "@/lib/activity-log";

/**
 * Instructor / staff comments on a cadet's profile.
 *
 * Editing and deleting are restricted to the comment's own author (or an
 * admin), even though several people hold `cadet-profiles` edit. A
 * signed comment that someone else can silently rewrite is not a record
 * of anything.
 */

export async function addCadetComment(rosterEntryId: string, body: string) {
  const session = await assertPagePermission("cadet-profiles", "edit");

  const text = body.trim();
  if (!text) throw new Error("Write something before saving the comment.");

  const comment = await prisma.cadetComment.create({
    data: { rosterEntryId, authorId: session.user.id, body: text }
  });

  await logActivity(session.user.id, "cadet-comment.created", "RosterEntry", rosterEntryId);
  revalidatePath(`/dashboard/cadets/${rosterEntryId}`);
  return {
    id: comment.id,
    body: comment.body,
    authorName: session.user.name ?? "You",
    createdAt: comment.createdAt.toISOString(),
    mine: true
  };
}

export async function updateCadetComment(commentId: string, body: string) {
  const session = await assertPagePermission("cadet-profiles", "edit");

  const existing = await prisma.cadetComment.findUnique({ where: { id: commentId } });
  if (!existing) throw new Error("That comment no longer exists.");
  if (existing.authorId !== session.user.id && !session.user.roles.includes("admin")) {
    throw new PermissionError("You can only edit your own comments.");
  }

  const text = body.trim();
  if (!text) throw new Error("A comment cannot be empty.");

  await prisma.cadetComment.update({ where: { id: commentId }, data: { body: text } });
  await logActivity(session.user.id, "cadet-comment.updated", "RosterEntry", existing.rosterEntryId);
  revalidatePath(`/dashboard/cadets/${existing.rosterEntryId}`);
}

export async function deleteCadetComment(commentId: string) {
  const session = await assertPagePermission("cadet-profiles", "edit");

  const existing = await prisma.cadetComment.findUnique({ where: { id: commentId } });
  if (!existing) return;
  if (existing.authorId !== session.user.id && !session.user.roles.includes("admin")) {
    throw new PermissionError("You can only delete your own comments.");
  }

  await prisma.cadetComment.delete({ where: { id: commentId } });
  await logActivity(session.user.id, "cadet-comment.deleted", "RosterEntry", existing.rosterEntryId);
  revalidatePath(`/dashboard/cadets/${existing.rosterEntryId}`);
}

/**
 * Attaches a portal account to a roster entry, or detaches one.
 *
 * Nothing in the portal could do this before, so RosterEntry.userId was
 * null for every cadet — and everything that reaches from an account
 * back to a cadet was therefore dead: the tracker's "link an online
 * attempt", the auto-link on test submission, and the test attempts
 * shown on this profile. A cadet could sit a promotion test and no part
 * of the promotion process would ever see it.
 *
 * Guarded rather than free-form: the account must not already belong to
 * a different cadet (userId is unique, so a silent steal would surface
 * later as a confusing constraint error), and the caller must hold
 * cadet-profiles edit.
 */
export async function linkPortalAccount(rosterEntryId: string, userId: string | null) {
  const session = await assertPagePermission("cadet-profiles", "edit");

  if (userId) {
    const existing = await prisma.rosterEntry.findUnique({
      where: { userId },
      select: { id: true, firstName: true, lastName: true }
    });
    if (existing && existing.id !== rosterEntryId) {
      throw new Error(
        `That account is already linked to ${existing.lastName}, ${existing.firstName}. Unlink it there first.`
      );
    }
  }

  await prisma.rosterEntry.update({ where: { id: rosterEntryId }, data: { userId } });

  await logActivity(
    session.user.id,
    userId ? "roster-entry.account-linked" : "roster-entry.account-unlinked",
    "RosterEntry",
    rosterEntryId,
    { userId }
  );

  revalidatePath(`/dashboard/cadets/${rosterEntryId}`);
  revalidatePath("/dashboard/cadets");
  revalidatePath("/dashboard/promotions/tracker");
}
