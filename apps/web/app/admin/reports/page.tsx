import { ReportsView } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { resolveReportAction } from "@/lib/operator/actions";
import { reportsForConsole } from "@/lib/operator/reports";
import { requireOperator } from "@/lib/operator/client";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage() {
  await requireOperator();
  return <ReportsView reports={await reportsForConsole()} resolve={resolveReportAction} />;
}
