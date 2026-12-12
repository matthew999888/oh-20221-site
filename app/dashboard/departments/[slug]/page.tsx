export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { canEditDepartment } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/permissions-server";
import { getDepartmentRole } from "@/lib/org";
import DeptContentEditor from "./DeptContentEditor";
import FlightCommanderGuidance from "./FlightCommanderGuidance";

/* =====================================================================
   Department pages — portal only
   ---------------------------------------------------------------------
   These used to live at /dept/[slug] on the public site. They are now
   behind sign-in, reached from the Departments dropdown in the sidebar.

   Two consequences of that move are deliberate:
   - The old OrgSiblingNav ("jump to another department") is gone. The
     sidebar dropdown does that job now, and keeping both would put two
     department switchers on one screen.
   - Viewing is gated on `dashboard`, the key every approved member
     holds, so any cadet can read any department's page. EDITING is
     still gated per-department by canEditDepartment — only that
     department's officer, or an admin.
===================================================================== */

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const role = await getDepartmentRole(slug);
  return { title: role.name };
}

export default async function DepartmentPage({ params }: { params: Promise<{ slug: string }> }) {
  const session = await requirePagePermission("dashboard", "view");
  const { slug } = await params;

  const role = await getDepartmentRole(slug);
  const editable = canEditDepartment(session.user.roles, role.slug);

  const key = `dept:${role.slug}`;
  const block =
    (await prisma.contentBlock.findUnique({
      where: { key },
      include: { boxes: { orderBy: { order: "asc" } } }
    })) ??
    (await prisma.contentBlock.create({
      data: {
        key,
        title: role.name,
        description: `Information and resources from the ${role.name}.`
      },
      include: { boxes: { orderBy: { order: "asc" } } }
    }));

  return (
    <div className="dash-page">
      <p className="dash-page__eyebrow">Department</p>
      <h1 className="dash-page__title">{role.name}</h1>

      {editable ? (
        <p className="dash-page__subtitle">
          <i className="fa-solid fa-pen" aria-hidden="true" /> You&rsquo;re this department&rsquo;s officer — edits save
          instantly.
        </p>
      ) : (
        <p className="dash-page__subtitle">
          Information and resources from the {role.name}. Only this department&rsquo;s officer can edit it.
        </p>
      )}

      {role.slug === "flight-commander" && <FlightCommanderGuidance />}

      <DeptContentEditor
        deptSlug={role.slug}
        contentBlockId={block.id}
        initialTitle={block.title}
        initialDescription={block.description ?? ""}
        initialBoxes={block.boxes}
        canEdit={editable}
      />
    </div>
  );
}
