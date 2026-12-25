import { createHmac } from "node:crypto";

import type { WebhookSettings } from "./settings";

/** What a call says. The same for an alert and for a test, so a receiver that takes one takes the other. */
export interface WebhookMessage {
  type: "alert" | "test";
  /** When it was noticed. */
  timestamp: string;
  data: {
    /** The instance's name. */
    instance: string;
    /** Which alert, such as `funds_low`. Null for a test. */
    kind: string | null;
    /** True when what an earlier call told of has ended. */
    over: boolean;
    title: string;
    about: string;
    /** The console page to open. Null while the instance doesn't know its own address. */
    url: string | null;
  };
}

/** What became of a call. A problem reads on from "didn't arrive: " and holds nothing the receiver said. */
export type WebhookResult = { sent: true } | { sent: false; problem: string };

export interface WebhookSender {
  /** `id` is the same each time a message is tried, so a receiver can tell it has it already. */
  send(id: string, message: WebhookMessage): Promise<WebhookResult>;
}

const ANSWER_MS = 10_000;

/** The signature Standard Webhooks describes, over the id, the time of this try and the body. */
export function signature(key: Buffer, id: string, seconds: number, body: string): string {
  return `v1,${createHmac("sha256", key).update(`${id}.${seconds}.${body}`).digest("base64")}`;
}

/** Slack reads these three as markup wherever they stand. */
const slackText = (text: string): string => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** A message as Slack shows one: the sentence in bold, what it means, and a link. */
export function slackBody({ data }: WebhookMessage): string {
  return JSON.stringify({ text: [`*${slackText(`${data.instance}: ${data.title}`)}*`, slackText(data.about), ...(data.url ? [`<${data.url}|Open the console>`] : [])].join("\n") });
}

/** Sends to the receiver the settings name. It isn't followed anywhere else, and nothing it answers is kept. */
export function webhookSender(settings: WebhookSettings, now: () => number = Date.now): WebhookSender {
  return {
    async send(id, message) {
      const body = settings.slack ? slackBody(message) : JSON.stringify(message);
      const seconds = Math.floor(now() / 1000);
      const signed: Record<string, string> = settings.key ? { "webhook-id": id, "webhook-timestamp": String(seconds), "webhook-signature": signature(settings.key, id, seconds, body) } : {};
      try {
        const response = await fetch(settings.url, { method: "POST", headers: { "content-type": "application/json", ...signed }, body, redirect: "manual", signal: AbortSignal.timeout(ANSWER_MS) });
        await response.body?.cancel();
        if (response.ok) return { sent: true };
        return { sent: false, problem: response.status >= 300 && response.status < 400 ? "the receiver sent it on to another address, which isn't followed" : `the receiver answered ${response.status}` };
      } catch (cause) {
        return { sent: false, problem: cause instanceof Error && cause.name === "TimeoutError" ? "the receiver took too long to answer" : "the receiver couldn't be reached" };
      }
    },
  };
}
