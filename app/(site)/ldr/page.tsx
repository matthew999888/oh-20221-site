export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { groupLdrTeams, listLdrRoles } from "@/lib/org";
import PageHeader from "../PageHeader";
import OrgIndexClient from "../OrgIndexClient";

export const metadata: Metadata = {
  title: "Teams & Activities",
  description: "LDR teams, committees, and competitive activities — OH-20221 AFJROTC."
};

export default async function LdrIndexPage() {
  const teams = await listLdrRoles();
  const groups = groupLdrTeams(teams).map((g) => ({
    label: g.label,
    blurb: g.blurb,
    items: g.items.map((t) => ({ id: t.id, name: t.name, slug: t.slug }))
  }));

  return (
    <>
      <PageHeader
        eyebrow="Unit Organization"
        title="Teams & Activities"
        lede="LDR teams, committees, and competitive activities, grouped by what they actually do."
      />

      <div className="pub-section pub-section--tight">
        <div className="pub-wrap">
          {teams.length === 0 ? (
            <p className="pub-empty">No teams have been set up yet.</p>
          ) : (
            <OrgIndexClient
              groups={groups}
              basePath="/ldr"
              ctaLabel="View team"
              searchLabel="Find a team or activity"
              emptyLabel="No team matches that search."
            />
          )}
        </div>
      </div>
    </>
  );
}
