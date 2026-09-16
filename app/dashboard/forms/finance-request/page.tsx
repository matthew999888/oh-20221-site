export const dynamic = "force-dynamic";

import { requirePagePermission } from "@/lib/permissions-server";
import { prisma } from "@/lib/prisma";
import { listDepartmentRoles } from "@/lib/org";
import FinanceRequestForm from "./FinanceRequestForm";
import type { FinanceRequestRow } from "./_actions";

export const metadata = { title: "Purchase Request" };

export default async function FinanceRequestPage() {
  const session = await requirePagePermission("cadet-forms", "view");

  const [departments, mine] = await Promise.all([
    listDepartmentRoles(),
    prisma.financeRequest.findMany({
      where: { requesterId: session.user.id },
      orderBy: { createdAt: "desc" }
    })
  ]);

  const rows: FinanceRequestRow[] = mine.map((r) => ({
    id: r.id,
    cadetName: r.cadetName,
    department: r.department,
    item: r.item,
    quantity: r.quantity,
    costPerItemCents: r.costPerItemCents,
    intendedUse: r.intendedUse,
    createdAt: r.createdAt.toISOString()
  }));

  // The cadet's own department, so the select starts on the right answer
  // for the common case. Their role slugs are on the session already;
  // matching against the department roles avoids a second query.
  const ownDepartment =
    departments.find((d) => session.user.roles.includes(d.slug))?.name ?? "";

  return (
    <FinanceRequestForm
      departments={departments.map((d) => d.name)}
      defaultName={session.user.name ?? ""}
      defaultDepartment={ownDepartment}
      initialRequests={rows}
    />
  );
}
