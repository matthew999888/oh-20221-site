export const dynamic = "force-dynamic";

import { canEdit, canView } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/permissions-server";
import { prisma } from "@/lib/prisma";
import { reasonLabels } from "@/lib/promotion-reasons";
import { managesAllStaffEvaluations, visibleStaffEvaluations } from "@/lib/staff-evaluation-workflow";
import StaffEvaluationForm from "./StaffEvaluationForm";

export default async function StaffEvaluationPage({
  searchParams
}: {
  searchParams: Promise<{ evaluation?: string }>;
}) {
  const { user } = await requirePagePermission("cadet-forms", "view");
  const { evaluation: selected } = await searchParams;
  const canSend = canEdit(user.roles, "flight-evaluation");
  const canDeleteSent = managesAllStaffEvaluations(user.roles);
  const [evaluations, roster, olderFlightEvaluations] = await Promise.all([
    prisma.staffEvaluation.findMany({
      where: visibleStaffEvaluations(user.id, user.roles),
      orderBy: { createdAt: "desc" },
      include: { evaluator: { select: { name: true } } }
    }),
    canSend ? prisma.rosterEntry.findMany({
      where: { active: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      select: { id: true, firstName: true, lastName: true, flight: true, rank: true }
    }) : [],
    canView(user.roles, "flight-evaluation") ? prisma.flightEvaluation.findMany({
      where: { cadets: { some: { staffEvaluation: null } } },
      orderBy: { evaluatedOn: "desc" },
      include: {
        submittedBy: { select: { name: true } },
        cadets: { include: { rosterEntry: { select: { firstName: true, lastName: true } } } }
      }
    }) : []
  ]);

  return (
    <StaffEvaluationForm
      roster={roster.map(({ id, firstName, lastName, flight, rank }) => ({
        id, name: `${lastName}, ${firstName}`, flight, rank
      }))}
      canSend={canSend}
      canDeleteSent={canDeleteSent}
      selected={selected}
      evaluations={evaluations.map((e) => ({
        id: e.id,
        evaluatorName: e.evaluator?.name ?? "Former evaluator",
        cadetName: e.cadetName,
        cadetRank: e.cadetRank,
        cadetFlight: e.cadetFlight,
        rosterEntryId: e.rosterEntryId,
        flightEvaluationCadetId: e.flightEvaluationCadetId,
        evalDate: e.evalDate.toISOString().slice(0, 10),
        readiness: e.readiness,
        totalScore: e.totalScore,
        ratings: e.ratings,
        comments: e.comments,
        sentToPersonnelAt: e.sentToPersonnelAt?.toISOString() ?? null,
        manageable: e.evaluatorId === user.id || canDeleteSent
      }))}
      legacy={olderFlightEvaluations.map((e) => ({
        id: e.id,
        flight: e.flight,
        date: e.evaluatedOn.toISOString().slice(0, 10),
        evaluator: e.submittedBy?.name,
        sent: Boolean(e.sentToPersonnelAt),
        note: e.instructorNote,
        cadets: e.cadets.map((c) => ({
          id: c.id,
          name: `${c.rosterEntry.lastName}, ${c.rosterEntry.firstName}`,
          ready: c.readyForPromotion,
          note: c.note,
          reasons: reasonLabels(c.reasons)
        }))
      }))}
    />
  );
}
