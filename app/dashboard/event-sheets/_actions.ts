"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertPagePermission } from "@/lib/permissions-server";
import { logActivity } from "@/lib/activity-log";

export type TimelineRow = { time: string; activity: string; responsible: string };

export type EventSheetInput = {
  title: string;
  eventDate: string; // yyyy-mm-dd
  startTime: string;
  endTime: string;
  location: string;
  uniform: string;
  oic: string;
  ncoic: string;
  purpose: string;
  personnelRequired: string;
  equipment: string;
  transportation: string;
  timeline: TimelineRow[];
  safety: string;
  budget: string;
  pocName: string;
  pocPhone: string;
  pocEmail: string;
  approvedBy: string;
  approvedOn: string; // yyyy-mm-dd or ""
};

/**
 * Empty strings are normalised to null so a blank field reads as "not
 * filled in" everywhere rather than as an empty line on the printed
 * sheet.
 */
function clean(v: string) {
  const t = v.trim();
  return t.length ? t : null;
}

function toData(data: EventSheetInput) {
  return {
    title: data.title.trim() || "Untitled Event",
    eventDate: new Date(data.eventDate),
    startTime: clean(data.startTime),
    endTime: clean(data.endTime),
    location: clean(data.location),
    uniform: clean(data.uniform),
    oic: clean(data.oic),
    ncoic: clean(data.ncoic),
    purpose: clean(data.purpose),
    personnelRequired: clean(data.personnelRequired),
    equipment: clean(data.equipment),
    transportation: clean(data.transportation),
    // Rows with nothing in them are dropped rather than stored, so the
    // spare blank row the editor always keeps at the bottom never turns
    // into an empty line on the sheet.
    timeline: data.timeline.filter((r) => r.time.trim() || r.activity.trim() || r.responsible.trim()),
    safety: clean(data.safety),
    budget: clean(data.budget),
    pocName: clean(data.pocName),
    pocPhone: clean(data.pocPhone),
    pocEmail: clean(data.pocEmail),
    approvedBy: clean(data.approvedBy),
    approvedOn: data.approvedOn ? new Date(data.approvedOn) : null
  };
}

export async function createEventSheet(data: EventSheetInput) {
  const session = await assertPagePermission("event-sheets", "edit");

  const sheet = await prisma.eventSheet.create({
    data: { ...toData(data), preparedById: session.user.id, preparedOn: new Date() }
  });

  await logActivity(session.user.id, "event-sheet.created", "EventSheet", sheet.id, { title: sheet.title });
  revalidatePath("/dashboard/event-sheets");
  return sheet.id;
}

export async function updateEventSheet(id: string, data: EventSheetInput) {
  const session = await assertPagePermission("event-sheets", "edit");

  await prisma.eventSheet.update({ where: { id }, data: toData(data) });

  await logActivity(session.user.id, "event-sheet.updated", "EventSheet", id);
  revalidatePath("/dashboard/event-sheets");
}

export async function deleteEventSheet(id: string) {
  const session = await assertPagePermission("event-sheets", "edit");

  await prisma.eventSheet.delete({ where: { id } });

  await logActivity(session.user.id, "event-sheet.deleted", "EventSheet", id);
  revalidatePath("/dashboard/event-sheets");
}

/**
 * Turns a planned sheet into a row in the hours/attendance tracker, so
 * the event a cadet gets credit for is the same event that was planned.
 * Attendance is deliberately left empty: who actually turned up is
 * recorded after the event, on the tracker, by whoever took the roll.
 */
export async function createEventFromSheet(id: string, hours: number) {
  const session = await assertPagePermission("event-sheets", "edit");

  const sheet = await prisma.eventSheet.findUnique({ where: { id } });
  if (!sheet) throw new Error("That event sheet no longer exists.");
  if (sheet.eventId) throw new Error("This sheet already has an event in the tracker.");

  const event = await prisma.event.create({
    data: {
      title: sheet.title,
      type: "other",
      date: sheet.eventDate,
      hours: Number.isFinite(hours) && hours > 0 ? hours : 0,
      location: sheet.location,
      description: sheet.purpose,
      createdById: session.user.id
    }
  });

  await prisma.eventSheet.update({ where: { id }, data: { eventId: event.id } });

  await logActivity(session.user.id, "event-sheet.event-created", "EventSheet", id, { eventId: event.id });
  revalidatePath("/dashboard/event-sheets");
  revalidatePath("/dashboard/events");
  return event.id;
}
