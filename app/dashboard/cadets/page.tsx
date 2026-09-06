export const dynamic = "force-dynamic";

import { requirePagePermission } from "@/lib/permissions-server";
import { prisma } from "@/lib/prisma";
import CadetDirectory, { type CadetListItem } from "./CadetDirectory";

/**
 * Cadet profiles index.
 *
 * Gated on `cadet-profiles`, which only the Personnel Officer and the
 * command staff (Corps Commander, Vice, Executive Officer,
 * Superintendent, 1st Sergeant) hold — plus admin. Every other role,
 * including department heads who can see the plain roster, gets
 * redirected to the dashboard.
 */
export default async function CadetsIndexPage() {
  await requirePagePermission("cadet-profiles", "view");

  const roster = await prisma.rosterEntry.findMany({
    orderBy: [{ active: "desc" }, { lastName: "asc" }, { firstName: "asc" }],
    include: {
      user: { select: { id: true } },
      _count: { select: { promotionCases: true, comments: true, eventAttendance: true } }
    }
  });

  const cadets: CadetListItem[] = roster.map((r) => ({
    id: r.id,
    name: `${r.lastName}, ${r.firstName}`,
    flight: r.flight,
    rank: r.rank,
    grade: r.grade,
    positionTitle: r.positionTitle,
    active: r.active,
    hasAccount: Boolean(r.user),
    promotionCases: r._count.promotionCases,
    comments: r._count.comments,
    events: r._count.eventAttendance
  }));

  return (
    <div className="dash-page">
      <h1 className="dash-page__title">Cadet Profiles</h1>
      <p className="dash-page__subtitle">
        The full file on each cadet &mdash; rank history, promotion attempts, test scores, event hours, and staff
        comments. Restricted to the Personnel Officer and command staff.
      </p>

      <CadetDirectory cadets={cadets} />
    </div>
  );
}
