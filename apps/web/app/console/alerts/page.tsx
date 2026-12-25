import { AlertsView } from "@livepeer/console";
import type { Metadata } from "next";

import { emailSetup } from "@/lib/email";
import { mobileConsoleEnabled } from "@/lib/operator-devices";
import { chooseEmailAlertsAction, testEmailAlertAction } from "@/lib/operator/actions";
import { ownEmail } from "@/lib/operator/email-alerts";
import { requireOperator } from "@/lib/operator/client";

export const metadata: Metadata = { title: "Alerts" };

export default async function AlertsPage() {
  const { session } = await requireOperator();
  return <AlertsView email={await ownEmail(session.userId)} connection={emailSetup()} phones={await mobileConsoleEnabled()} choose={chooseEmailAlertsAction} test={testEmailAlertAction} />;
}
