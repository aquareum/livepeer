import { OPERATOR_DATA_SOURCES } from "@livepeer/api-client";
import { BillingView, NoBilling } from "@livepeer/console";
import type { Metadata } from "next";

import { refundPaymentAction, updateBillingAction } from "@/lib/operator/actions";
import { mockOnly } from "@/lib/operator/clearinghouse";
import { operatorApi } from "@/lib/operator/client";

export const metadata: Metadata = { title: "Billing" };

export default async function BillingPage() {
  const client = await operatorApi();
  // Nothing takes card payments yet, so what there is to show is made up, which is for sample data alone.
  if (OPERATOR_DATA_SOURCES.listPayments === "mock" && !mockOnly()) return <NoBilling />;
  const [settings, payments] = await Promise.all([client.getBillingSettings(), client.listPayments()]);
  return (
    <BillingView
      settings={settings.data}
      payments={payments.data}
      update={updateBillingAction}
      refund={refundPaymentAction}
      sources={[{ name: "getBillingSettings", source: settings.source }, { name: "listPayments", source: payments.source }]}
    />
  );
}
