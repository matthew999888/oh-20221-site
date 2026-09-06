export const dynamic = "force-dynamic";

import { requirePagePermission } from "@/lib/permissions-server";
import { canEdit } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { parseReasonIds } from "@/lib/promotion-reasons";
import ProcessNav from "../_components/ProcessNav";
import FlightEvaluationClient, {
  type EvaluationRecord,
  type RosterCadet
} from "./FlightEvaluationClient";

/**
 * Step 1 of the promotion process: the Flight Evaluation Form.
 *
 * Personnel and command staff hold "view" here so they can read what a
 * commander submitted; only the Flight Commander role (and admin) holds
 * "edit" and can author one.
 */
export default async function FlightEvaluationPage() {
  const session = await requirePagePermission("flight-evaluation", "view");
  const editable = canEdit(session.user.roles, "flight-evaluation");

  const [evaluations, roster] = await Promise.all([
    prisma.flightEvaluation.findMany({
      orderBy: [{ evaluatedOn: "desc" }, { createdAt: "desc" }],
      include: {
        submittedBy: { select: { name: true } },
        cadets: { include: { rosterEntry: true } }
      }
    }),
    prisma.rosterEntry.findMany({
      where: { active: true },
      orderBy: [{ flight: "asc" }, { lastName: "asc" }, { firstName: "asc" }]
    })
  ]);

  const cadets: RosterCadet[] = roster.map((r) => ({
    id: r.id,
    name: `${r.lastName}, ${r.firstName}`,
    flight: r.flight,
    rank: r.rank,
    grade: r.grade
  }));

  const records: EvaluationRecord[] = evaluations.map((e) => ({
    id: e.id,
    flight: e.flight,
    evaluatedOn: e.evaluatedOn.toISOString().slice(0, 10),
    instructorNote: e.instructorNote ?? "",
    sentToPersonnelAt: e.sentToPersonnelAt ? e.sentToPersonnelAt.toISOString() : null,
    submittedByName: e.submittedBy?.name ?? null,
    cadets: e.cadets.map((c) => ({
      rosterEntryId: c.rosterEntryId,
      name: `${c.rosterEntry.lastName}, ${c.rosterEntry.firstName}`,
      rank: c.rosterEntry.rank,
      readyForPromotion: c.readyForPromotion,
      reasons: parseReasonIds(c.reasons),
      note: c.note ?? ""
    }))
  }));

  // Flights that actually exist on the roster. Offered as a datalist
  // rather than a locked <select> because a commander evaluating a
  // newly-formed flight should not be blocked on someone updating the
  // roster first.
  const flights = Array.from(new Set(roster.map((r) => r.flight).filter((f): f is string => Boolean(f)))).sort();

  return (
    <div className="dash-page">
      <h1 className="dash-page__title">Flight Evaluation Form</h1>
      <ProcessNav current="flight-evaluation" />
      <p className="dash-page__subtitle">
        Step 1 of 4. The flight commander &mdash; with the flight instructor&rsquo;s help where needed &mdash; marks
        which cadets are ready for promotion and why. Every cadet in the flight is recorded, including those not
        being put up, so the decision is reviewable later. Sending the form to Personnel starts step 2.
      </p>

      <FlightEvaluationClient
        initialEvaluations={records}
        roster={cadets}
        flights={flights}
        editable={editable}
      />
    </div>
  );
}
