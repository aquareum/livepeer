import { AlertsView } from "@livepeer/console";
import type { Metadata } from "next";

import { ConsoleLink } from "@/components/console";
import { approveProposalAction, closeFindingAction } from "@/lib/operator/actions";
import { requireOperator } from "@/lib/operator/client";
import { doneAlerts, openAlerts } from "@/lib/operator/notices";

export const metadata: Metadata = { title: "Alerts" };

export default async function AlertsPage({ searchParams }: { searchParams: Promise<{ show?: string | string[] }> }) {
  await requireOperator();
  const showing = (await searchParams).show === "done" ? "done" : "open";
  return <AlertsView alerts={await (showing === "done" ? doneAlerts() : openAlerts())} showing={showing} answers={{ close: closeFindingAction, approve: approveProposalAction }} Link={ConsoleLink} />;
}
