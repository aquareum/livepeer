import { createHmac } from "node:crypto";

import type { WebhookService, WebhookSettings } from "./settings";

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

/** What a test says. `url` is where the console's alert settings are, when the instance knows its own address. */
export const testMessage = (instance: string, url: string | null, at: number): WebhookMessage => ({
  type: "test",
  timestamp: new Date(at).toISOString(),
  data: { instance, kind: null, over: false, title: "Alerts arrive here", about: "This is a test sent from the console. Nothing needs doing.", url },
});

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

/** Everything Discord reads as markup. Mentions are switched off as well. */
const discordText = (text: string): string => text.replace(/[\\*_~`|<>[\]]/g, "\\$&");
/** The most Discord takes in one message. */
const DISCORD_MAX = 2000;
/** Discord's flag for a message with no preview of what it links to. */
const NO_PREVIEW = 1 << 2;

/** As much of an escaped text as fits, never ending between a backslash and what it escapes, or inside a character. */
function cut(text: string, most: number): string {
  let kept = "";
  for (const [piece] of text.matchAll(/\\.|./gsu)) {
    if (kept.length + piece.length > most) break;
    kept += piece;
  }
  return kept;
}

export function discordBody({ data }: WebhookMessage): string {
  const link = data.url ? `\n[Open the console](${data.url})` : "";
  return JSON.stringify({ content: cut(`**${discordText(`${data.instance}: ${data.title}`)}**\n${discordText(data.about)}`, DISCORD_MAX - link.length) + link, allowed_mentions: { parse: [] }, flags: NO_PREVIEW });
}

/** A message as a Teams workflow posts one: a card. A text run is shown as it is written, with nothing read as markup. */
export function teamsBody({ data }: WebhookMessage): string {
  const line = (text: string, weight: "Bolder" | "Default") => ({ type: "RichTextBlock", inlines: [{ type: "TextRun", text, weight }] });
  return JSON.stringify({
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        contentUrl: null,
        content: {
          $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
          type: "AdaptiveCard",
          version: "1.2",
          body: [line(`${data.instance}: ${data.title}`, "Bolder"), line(data.about, "Default")],
          ...(data.url ? { actions: [{ type: "Action.OpenUrl", title: "Open the console", url: data.url }] } : {}),
        },
      },
    ],
  });
}

const BODIES: Readonly<Record<WebhookService, (message: WebhookMessage) => string>> = { slack: slackBody, discord: discordBody, teams: teamsBody, other: JSON.stringify };

/** Makes one call and says what became of it. Nothing the receiver answers is kept but its status. */
export type Post = (url: string, headers: Record<string, string>, body: string) => Promise<WebhookResult>;

/** Calls an address set where the instance runs, by someone who could reach anything it can. */
const post: Post = async (url, headers, body) => {
  try {
    const response = await fetch(url, { method: "POST", headers, body, redirect: "manual", signal: AbortSignal.timeout(ANSWER_MS) });
    await response.body?.cancel();
    if (response.ok) return { sent: true };
    return { sent: false, problem: response.status >= 300 && response.status < 400 ? "the receiver sent it on to another address, which isn't followed" : `the receiver answered ${response.status}` };
  } catch (cause) {
    return { sent: false, problem: cause instanceof Error && cause.name === "TimeoutError" ? "the receiver took too long to answer" : "the receiver couldn't be reached" };
  }
};

/** Sends to the receiver the settings name. It isn't followed anywhere else, and nothing it answers is kept. */
export function webhookSender(settings: WebhookSettings, now: () => number = Date.now, call: Post = post): WebhookSender {
  return {
    send(id, message) {
      const body = BODIES[settings.service](message);
      const seconds = Math.floor(now() / 1000);
      const signed: Record<string, string> = settings.key ? { "webhook-id": id, "webhook-timestamp": String(seconds), "webhook-signature": signature(settings.key, id, seconds, body) } : {};
      return call(settings.url, { "content-type": "application/json", ...signed }, body);
    },
  };
}
