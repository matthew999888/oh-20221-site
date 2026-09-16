export const dynamic = "force-dynamic";

import { requirePagePermission } from "@/lib/permissions-server";
import { prisma } from "@/lib/prisma";
import FinanceQueueClient, { type QueueRow } from "./FinanceQueueClient";

/* =====================================================================
   Finance Officer's queue
   ---------------------------------------------------------------------
   Every purchase request the unit has filed. Gated on "finance-requests"
   — the Finance Officer holds edit; Mission Support and command staff
   hold view; nobody else sees it, including the cadets who filed them
   (they see only their own, on the form page).
===================================================================== */

export const metadata = { title: "Purchase Requests" };

export default async function FinanceRequestsPage() {
  await requirePagePermission("finance-requests", "view");

  const requests = await prisma.financeRequest.findMany({
    orderBy: { createdAt: "desc" },
    include: { requester: { select: { name: true, email: true } } }
  });

  const rows: QueueRow[] = requests.map((r) => ({
    id: r.id,
    cadetName: r.cadetName,
    department: r.department,
    item: r.item,
    quantity: r.quantity,
    costPerItemCents: r.costPerItemCents,
    intendedUse: r.intendedUse,
    createdAt: r.createdAt.toISOString(),
    submittedBy: r.requester.name || r.requester.email
  }));

  return <FinanceQueueClient rows={rows} />;
}
