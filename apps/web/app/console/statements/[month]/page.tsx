import { StatementView } from "@livepeer/console";
import { monthName } from "@livepeer/console/statement-words";
import { monthWindow } from "@livepeer/api-client";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ADMIN_PATHS } from "@/lib/admin-paths";
import { operatorApi } from "@/lib/operator/client";
import { readStatement } from "@/lib/operator/statements";

type Params = { params: Promise<{ month: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { month } = await params;
  return { title: monthWindow(month) ? `Statement, ${monthName(month)}` : "Statements" };
}

export default async function StatementPage({ params }: Params) {
  const { month } = await params;
  const statement = await readStatement(await operatorApi(), month);
  if (!statement) notFound();
  const here = `${ADMIN_PATHS.statements}/${month}`;
  return <StatementView statement={statement.data} files={statement.data.open ? null : { pdf: `${here}/pdf`, spreadsheet: `${here}/spreadsheet` }} sources={[{ name: "readStatement", source: statement.source }]} />;
}
