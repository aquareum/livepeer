import { AlertSettingsView } from "@livepeer/console";
import type { Metadata } from "next";

import { ConsoleLink } from "@/components/console";
import { emailSetup } from "@/lib/email";
import { mobileConsoleEnabled } from "@/lib/operator-devices";
import { addDestinationAction, chooseDestinationAlertsAction, chooseEmailAlertsAction, removeDestinationAction, testDestinationAction, testEmailAlertAction } from "@/lib/operator/actions";
import { ownEmail, teamDestinations } from "@/lib/operator/alert-views";
import { requireOperator } from "@/lib/operator/client";

export const metadata: Metadata = { title: "Alert settings" };

export default async function AlertSettingsPage() {
  const { session } = await requireOperator();
  const [email, destinations, phones] = await Promise.all([ownEmail(session.userId), teamDestinations(), mobileConsoleEnabled()]);
  return (
    <AlertSettingsView
      email={{ initial: email, connection: emailSetup(), choose: chooseEmailAlertsAction, test: testEmailAlertAction }}
      team={{ initial: destinations, choose: chooseDestinationAlertsAction, test: testDestinationAction, add: addDestinationAction, remove: removeDestinationAction }}
      phones={phones}
      Link={ConsoleLink}
    />
  );
}
