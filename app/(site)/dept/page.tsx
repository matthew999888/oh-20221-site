export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { groupDepartments, listDepartmentRoles } from "@/lib/org";
import PageHeader from "../PageHeader";
import OrgIndexClient from "../OrgIndexClient";

export const metadata: Metadata = {
  title: "Departments",
  description: "Unit staff sections and the officers who lead them — OH-20221 AFJROTC."
};

export default async function DepartmentsIndexPage() {
  const departments = await listDepartmentRoles();
  const groups = groupDepartments(departments).map((g) => ({
    label: g.label,
    blurb: g.blurb,
    items: g.items.map((d) => ({ id: d.id, name: d.name, slug: d.slug }))
  }));

  return (
    <>
      <PageHeader
        eyebrow="Unit Organization"
        title="Departments"
        lede="Unit staff sections and the officers who lead them, grouped the way the corps is organised."
      />

      <div className="pub-section pub-section--tight">
        <div className="pub-wrap">
          {departments.length === 0 ? (
            <p className="pub-empty">No departments have been set up yet.</p>
          ) : (
            <OrgIndexClient
              groups={groups}
              basePath="/dept"
              ctaLabel="View department"
              searchLabel="Find a department"
              emptyLabel="No department matches that search."
            />
          )}
        </div>
      </div>
    </>
  );
}
