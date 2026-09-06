export const dynamic = "force-dynamic";

import { requirePagePermission } from "@/lib/permissions-server";
import { canEdit } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import EventSheetsClient, { type EventSheetRecord, type TimelineRow } from "./EventSheetsClient";

function parseTimeline(value: unknown): TimelineRow[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const r = row as Record<string, unknown>;
    return [
      {
        time: typeof r.time === "string" ? r.time : "",
        activity: typeof r.activity === "string" ? r.activity : "",
        responsible: typeof r.responsible === "string" ? r.responsible : ""
      }
    ];
  });
}

export default async function EventSheetsPage() {
  const session = await requirePagePermission("event-sheets", "view");
  const editable = canEdit(session.user.roles, "event-sheets");

  const sheets = await prisma.eventSheet.findMany({
    orderBy: { eventDate: "desc" },
    include: { preparedBy: { select: { name: true } } }
  });

  const records: EventSheetRecord[] = sheets.map((s) => ({
    id: s.id,
    eventId: s.eventId,
    title: s.title,
    eventDate: s.eventDate.toISOString().slice(0, 10),
    startTime: s.startTime ?? "",
    endTime: s.endTime ?? "",
    location: s.location ?? "",
    uniform: s.uniform ?? "",
    oic: s.oic ?? "",
    ncoic: s.ncoic ?? "",
    purpose: s.purpose ?? "",
    personnelRequired: s.personnelRequired ?? "",
    equipment: s.equipment ?? "",
    transportation: s.transportation ?? "",
    timeline: parseTimeline(s.timeline),
    safety: s.safety ?? "",
    budget: s.budget ?? "",
    pocName: s.pocName ?? "",
    pocPhone: s.pocPhone ?? "",
    pocEmail: s.pocEmail ?? "",
    approvedBy: s.approvedBy ?? "",
    approvedOn: s.approvedOn ? s.approvedOn.toISOString().slice(0, 10) : "",
    preparedByName: s.preparedBy?.name ?? null,
    preparedOn: s.preparedOn ? s.preparedOn.toISOString().slice(0, 10) : ""
  }));

  return (
    <div className="dash-page">
      <h1 className="dash-page__title">Event Sheets</h1>
      <p className="dash-page__subtitle">
        The unit&rsquo;s event sheet, filled out online. Save any sheet as a PDF or print it, and turn an approved
        sheet into a row in the Event &amp; Hours Tracker so the event cadets get credit for is the event that was
        planned.
      </p>

      <EventSheetsClient initialSheets={records} editable={editable} />
    </div>
  );
}
