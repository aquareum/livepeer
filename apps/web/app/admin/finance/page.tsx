import { FinanceView } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { ConsoleLink } from "@/components/console";
import { refundPaymentAction } from "@/lib/operator/actions";
import { operatorApi, pricing } from "@/lib/operator/client";

export const metadata: Metadata = { title: "Finance" };

const DAYS = 30;

export default async function FinancePage() {
  const client = await operatorApi();
  const [summary, payments] = await Promise.all([client.getCostSummary(DAYS), client.listPayments()]);
  const { default: base, perApp } = await pricing();
  return (
    <FinanceView
      summary={summary.data}
      days={DAYS}
      markup={{ default: base, perApp }}
      payments={payments.data}
      refund={refundPaymentAction}
      Link={ConsoleLink}
      sources={[{ name: "getCostSummary", source: summary.source }, { name: "retail (markup rule)", source: "mock" }, { name: "listPayments", source: payments.source }]}
    />
  );
}
