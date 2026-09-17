import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listDepartmentRoles } from "@/lib/org";
import DashboardShell from "@/components/dashboard/DashboardShell";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect("/login?next=" + encodeURIComponent("/dashboard"));
  }

  if (session.user.status === "pending" || session.user.roles.length === 0) {
    redirect("/waiting-approval");
  }

  // Departments come from the database rather than the static NAV_SECTIONS
  // list: they are Role rows, and a unit that adds or renames one should
  // see the sidebar follow without a code change.
  const [roleRecords, departments] = await Promise.all([
    prisma.role.findMany({
      where: { slug: { in: session.user.roles } },
      select: { name: true }
    }),
    listDepartmentRoles()
  ]);
  const roleLabel = roleRecords.map((r) => r.name).join(", ") || "Cadet";

  return (
    <DashboardShell
      roles={session.user.roles}
      name={session.user.name ?? "Cadet"}
      roleLabel={roleLabel}
      departments={departments.map((d) => ({ name: d.name, slug: d.slug }))}
    >
      {children}
    </DashboardShell>
  );
}
