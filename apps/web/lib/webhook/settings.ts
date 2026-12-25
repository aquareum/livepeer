import { isIP } from "node:net";

import { isLocalAddress } from "../auth/test-sign-in";

/** Where the instance sends its alerts as calls, and what it signs them with. */
export interface WebhookSettings {
  url: string;
  /** All of the address that is ever shown: the rest can be a secret, as it is in Slack's. */
  host: string;
  /** Slack takes a message in a shape of its own, and doesn't check a signature. */
  slack: boolean;
  /** Null for Slack, whose address is the secret. */
  key: Buffer | null;
}

/** A signing secret as Standard Webhooks writes one: `whsec_`, then 24 to 64 bytes in base64. */
const SECRET = /^whsec_([A-Za-z0-9+/]+={0,2})$/;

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
  if (url.hostname === "hooks.slack.com") return { ok: true, value: { ...settings, slack: true, key: null } };
  if (!secret) return { ok: false, problem: "ALERT_WEBHOOK_SECRET missing" };
  const key = Buffer.from(SECRET.exec(secret)?.[1] ?? "", "base64");
  if (key.length < 24 || key.length > 64) return { ok: false, problem: "ALERT_WEBHOOK_SECRET isn't whsec_ followed by 24 to 64 bytes in base64" };
  return { ok: true, value: { ...settings, slack: false, key } };
}
