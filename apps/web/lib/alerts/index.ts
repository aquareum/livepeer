import "server-only";

import { after } from "next/server";

import { storeOver } from "../data/database";
import { emailSender } from "../email";
import { instance } from "../instance";
import { mobileConsoleEnabled, operatorAudit, operatorDevices } from "../operator-devices";
import { operators } from "../operators";
import { pushSender } from "../push";
import { alertWebhook as webhookSender } from "../webhook";
import { emailAlerts, type EmailAlerts } from "./email";
import { postgresEmailChoiceStore } from "./email-postgres";
import { postgresAlertsStore } from "./postgres";
import { alertsService, type Alerts } from "./service";
import { webhookAlerts, type WebhookAlerts } from "./webhook";
import { postgresWebhookStore } from "./webhook-postgres";

const store = storeOver(postgresAlertsStore);
const choices = storeOver(postgresEmailChoiceStore);
const calls = storeOver(postgresWebhookStore);

const name = async (): Promise<string> => (await instance()).name;
/** No request says where the console is when a round finds something, so only the config can. */
const base = async (): Promise<string | null> => ((domain) => (domain ? `https://${domain}` : null))((await instance()).domain);

/** The instance's alerts by email. Nothing is kept between calls: every part is looked up as it is used. */
export function alertEmails(): EmailAlerts {
  return emailAlerts({
    store: choices(),
    team: () => operators().operators(),
    sender: emailSender,
    name,
    base,
  });
}

/** The instance's alerts to its webhook, looked up the same way. */
export function alertWebhook(): WebhookAlerts {
  return webhookAlerts({ store: calls(), sender: webhookSender, name, base });
}

let built: { store: ReturnType<typeof store>; alerts: Alerts } | null = null;

/**
 * The instance's alerts to the people who run it (docs/mobile/plan.md, section 18.9). One per process and per
 * place its state is kept. What it depends on is looked up each time it is used, so a changed secret, config
 * or set of credentials is followed.
 */
export function alerts(): Alerts {
  const kept = store();
  if (built?.store !== kept) {
    built = {
      store: kept,
      alerts: alertsService({
        store: kept,
        sessions: operatorDevices,
        audit: operatorAudit,
        sender: pushSender,
        emails: alertEmails,
        webhook: alertWebhook,
        enabled: mobileConsoleEnabled,
        name,
        // A send a request sets off is finished after the answer has gone. On a host that stops between
        // requests the host has to be told to wait for it; outside a request there is nothing to tell.
        keepAlive(work) {
          try {
            after(work);
          } catch {
            // Not in a request: a timer or a test. The process is there until the work is done.
          }
        },
      }),
    };
  }
  return built.alerts;
}
