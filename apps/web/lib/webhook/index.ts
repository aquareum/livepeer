import "server-only";

import { mockMode } from "../auth/secret";
import { env } from "../env";
import { readWebhook } from "./settings";
import { webhookSender, type WebhookSender } from "./send";

/** Whether the instance can call a webhook: ready, not set up (which is fine: it is optional), or set up wrongly. */
export type WebhookSetup = { state: "ready" | "none" | "problem"; detail: string; /** Who receives the calls, as far as may be shown. Null when nobody does. */ to: string | null };

/** What the settings alone say, in words safe to show an operator. The receiver is asked nothing. */
export function webhookSetup(): WebhookSetup {
  if (mockMode()) return { state: "ready", detail: "recorded, not sent (mock-only mode)", to: null };
  const webhook = readWebhook(env);
  if (!webhook) return { state: "none", detail: "no webhook", to: null };
  if (!webhook.ok) return { state: "problem", detail: webhook.problem, to: null };
  const to = webhook.value.slack ? "Slack" : webhook.value.host;
  return { state: "ready", detail: `to ${to}`, to };
}

/** What calls the instance's webhook, or null while there is none. In mock-only mode it contacts nobody: every call is kept as it is, so there is nothing more to record. */
export function alertWebhook(): WebhookSender | null {
  if (mockMode()) return { send: async () => ({ sent: true }) };
  const webhook = readWebhook(env);
  return webhook?.ok ? webhookSender(webhook.value) : null;
}
