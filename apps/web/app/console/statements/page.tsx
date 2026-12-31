import { StatementsView } from "@livepeer/console";
import { dayName } from "@livepeer/console/statement-words";
import type { Metadata } from "next";

import { ConsoleLink } from "@/components/console";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { operatorApi } from "@/lib/operator/client";
import { listStatements, MONTHS_SHOWN } from "@/lib/operator/statements";

export const metadata: Metadata = { title: "Statements" };

const at = (month: string) => `${ADMIN_PATHS.statements}/${month}`;

export default async function StatementsPage({ searchParams }: { searchParams: Promise<{ months?: string | string[] }> }) {
  const { months: asked } = await searchParams;
  const count = Number(asked) > MONTHS_SHOWN ? Number(asked) : MONTHS_SHOWN;
  const now = new Date();
  const { data: months, source, earlier } = await listStatements(await operatorApi(), count, now);
  return (
    <StatementsView
      months={months}
      earlier={earlier ? `${ADMIN_PATHS.statements}?months=${count + MONTHS_SHOWN}` : null}
      next={dayName(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString())}
      hrefOf={at}
      pdfOf={(month) => `${at(month)}/pdf`}
      Link={ConsoleLink}
      sources={[{ name: "listStatements", source }]}
    />
  );
}
