import { isIP } from "node:net";

import { isLocalAddress } from "../auth/test-sign-in";

/** Who receives the calls. Each of the first three takes a message in a shape of its own, and its address is the secret. */
export type WebhookService = "slack" | "discord" | "teams" | "other";

export const SERVICE_NAMES: Readonly<Record<WebhookService, string>> = { slack: "Slack", discord: "Discord", teams: "Microsoft Teams", other: "a webhook" };

/** The id of the destination set where the instance runs, beside those added in the console. */
export const SET_IN_ENV = "env";

/** The service an address plainly belongs to. A Teams address can be on several hosts that other things use too, so it is never guessed. */
export function serviceAt(url: URL): WebhookService {
  if (url.hostname === "hooks.slack.com" || url.hostname === "hooks.slack-gov.com") return "slack";
  if (/^(?:(?:canary|ptb)\.)?discord(?:app)?\.com$/.test(url.hostname) && url.pathname.startsWith("/api/webhooks/")) return "discord";
  return "other";
}

/** Where the instance sends its alerts as calls, and what it signs them with. */
export interface WebhookSettings {
  url: string;
  /** All of the address that is ever shown: the rest can be a secret, as it is in Slack's. */
  host: string;
  service: WebhookService;
  /** What each call is signed with. Null for a service whose address is the secret. */
  key: Buffer | null;
}

/** A signing secret as Standard Webhooks writes one: `whsec_`, then 24 to 64 bytes in base64. */
const SECRET = /^whsec_([A-Za-z0-9+/]+={0,2})$/;

/** The bytes a signing secret stands for. None when it isn't one. */
export const signingKey = (secret: string): Buffer => Buffer.from(SECRET.exec(secret)?.[1] ?? "", "base64");

/** Encrypted, unless it stays on the server or its own network: a container's name, or a private address. */
function mayBePlain(hostname: string): boolean {
  const address = hostname.replace(/^\[|\]$/g, "");
  return isIP(address) ? isLocalAddress(address) : !address.includes(".");
}

/**
 * The webhook as the environment names it. Null when nothing is set, which is fine: it is optional. Set to
 * something unusable, it says which part, and never repeats a value.
 */
export function readWebhook(env: (name: string) => string | undefined): { ok: true; value: WebhookSettings } | { ok: false; problem: string } | null {
  const [address, secret] = ["ALERT_WEBHOOK_URL", "ALERT_WEBHOOK_SECRET"].map((name) => env(name)?.trim() || undefined);
  if (!address && !secret) return null;
  if (!address) return { ok: false, problem: "ALERT_WEBHOOK_URL missing" };
  const url = URL.canParse(address) ? new URL(address) : null;
  if (!url || !["https:", "http:"].includes(url.protocol) || url.username || url.password) return { ok: false, problem: "ALERT_WEBHOOK_URL isn't a web address" };
  if (url.protocol === "http:" && !mayBePlain(url.hostname)) return { ok: false, problem: "ALERT_WEBHOOK_URL has to start with https" };
  const settings = { url: url.href, host: url.host };
  const service = serviceAt(url);
  if (service !== "other") return { ok: true, value: { ...settings, service, key: null } };
  if (!secret) return { ok: false, problem: "ALERT_WEBHOOK_SECRET missing" };
  const key = signingKey(secret);
  if (key.length < 24 || key.length > 64) return { ok: false, problem: "ALERT_WEBHOOK_SECRET isn't whsec_ followed by 24 to 64 bytes in base64" };
  return { ok: true, value: { ...settings, service, key } };
}
