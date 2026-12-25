import { AlertsView } from "@livepeer/console";
import type { Metadata } from "next";

import { emailSetup } from "@/lib/email";
import { mobileConsoleEnabled } from "@/lib/operator-devices";
import { chooseEmailAlertsAction, chooseWebhookAlertsAction, testEmailAlertAction, testWebhookAction } from "@/lib/operator/actions";
import { ownEmail, webhookState } from "@/lib/operator/alert-views";
import { requireOperator } from "@/lib/operator/client";
import { webhookSetup } from "@/lib/webhook";

export const metadata: Metadata = { title: "Alerts" };

export default async function AlertsPage() {
  const { session } = await requireOperator();
  const [email, webhook, phones] = await Promise.all([ownEmail(session.userId), webhookState(), mobileConsoleEnabled()]);
  const { to, ...connection } = webhookSetup();
  return (
    <AlertsView
      email={{ initial: email, connection: emailSetup(), choose: chooseEmailAlertsAction, test: testEmailAlertAction }}
      webhook={{ initial: webhook, connection, to, choose: chooseWebhookAlertsAction, test: testWebhookAction }}
      phones={phones}
    />
  );
}
