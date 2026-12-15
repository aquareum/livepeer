import { PaymentsView } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { updateBillingAction } from "@/lib/operator/actions";
import { operatorApi } from "@/lib/operator/client";

export const metadata: Metadata = { title: "Payments" };

export default async function PaymentsPage() {
  const settings = await (await operatorApi()).getBillingSettings();
  return <PaymentsView settings={settings.data} update={updateBillingAction} sources={[{ name: "getBillingSettings", source: settings.source }]} />;
}
