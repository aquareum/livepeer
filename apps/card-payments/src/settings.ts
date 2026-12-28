import { centsOfDecimal } from "./money";

export interface Settings {
  port: number;
  databaseUrl: string;
  /** Where a tenant's own key is checked. */
  engineUrl: string;
  /** Where funds are added: the engine's private address where it has one, else the same. */
  enginePrivateUrl: string;
  clearinghouseToken: string;
  stripeKey: string;
  /** The signing secret of a webhook made by hand. Null where the service makes its own. */
  stripeWebhookSecret: string | null;
  /** Where Stripe can reach this from the internet, or null where it can't. */
  webhookUrl: string | null;
  /** Whether the Stripe key takes real money. */
  livemode: boolean;
  /** Whether a tenant's customers may pay here. The Stripe account is then that tenant's own: it is who they pay. */
  customersPay: boolean;
  minCents: number;
  maxCents: number;
}

export class SettingsError extends Error {}

const yes = (value: string | undefined) => value === "1" || value === "true";

function origin(name: string, value: string): string {
  let url: URL | null = null;
  try {
    url = new URL(value);
  } catch {
    // Said below, without the value: an address can have a password in it.
  }
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new SettingsError(`${name} has to be an http or https address with nothing after the host, such as http://engine:8080`);
  }
  return url.origin;
}

/** Stripe sends its messages over https only, so an instance on somebody's own computer has nowhere to be told. */
function webhookUrlOf(value: string | undefined): string | null {
  if (!value || value.startsWith("http://")) return null;
  const url = URL.canParse(value) ? new URL(value) : null;
  if (url?.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw new SettingsError("WEBHOOK_URL has to be an https address with nothing after its path, such as https://video.example.com/api/card-payments/webhook");
  return url.href;
}

/** Whether it has no Stripe key yet. It then waits for one instead of failing, so a host can start it before its owner has the keys. */
export const waitsForKey = (env: Record<string, string | undefined>): boolean => !env.STRIPE_SECRET_KEY?.trim();

export function portOf(env: Record<string, string | undefined>): number {
  const port = Number(env.PORT?.trim() || "8095");
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new SettingsError("PORT has to be a port number");
  return port;
}

/**
 * The service's settings, or why it won't start. A Stripe test key costs a payer nothing, and what it adds can
 * be spent on real jobs, so each kind of key has to be allowed by name.
 */
export function readSettings(env: Record<string, string | undefined>): Settings {
  const need = (name: string): string => {
    const value = env[name]?.trim();
    if (!value) throw new SettingsError(`${name} is not set`);
    return value;
  };
  const cents = (name: string, usual: number): number => {
    const value = env[name]?.trim();
    if (!value) return usual;
    const read = centsOfDecimal(value);
    if (read === null || read < 100) throw new SettingsError(`${name} has to be an amount of dollars, 1 or more, such as 5 or 7.50`);
    return read;
  };

  const stripeKey = need("STRIPE_SECRET_KEY");
  const kind = /^(?:sk|rk)_(test|live)_/.exec(stripeKey)?.[1];
  if (!kind) throw new SettingsError("STRIPE_SECRET_KEY has to be a Stripe secret or restricted key: it starts with sk_ or rk_");
  const livemode = kind === "live";
  if (livemode && !yes(env.TAKE_REAL_PAYMENTS)) {
    throw new SettingsError("STRIPE_SECRET_KEY takes real money. Set TAKE_REAL_PAYMENTS=1 to allow that, or use a test key");
  }
  const customersPay = yes(env.CUSTOMERS_PAY);
  // What an instance's own customers are given comes out of its own funds, and nobody is sold any until its owner turns selling on.
  if (!livemode && !customersPay && !yes(env.TEST_PAYMENTS_ADD_FUNDS)) {
    throw new SettingsError("STRIPE_SECRET_KEY is a test key: its payments are free, and what they add can pay for real jobs. Set TEST_PAYMENTS_ADD_FUNDS=1 only on a clearinghouse whose wallet is empty or yours to spend");
  }
  const stripeWebhookSecret = env.STRIPE_WEBHOOK_SECRET?.trim() || null;
  if (stripeWebhookSecret && !stripeWebhookSecret.startsWith("whsec_")) throw new SettingsError("STRIPE_WEBHOOK_SECRET has to be the webhook's signing secret: it starts with whsec_");

  const minCents = cents("CARD_PAYMENT_MIN_USD", 500);
  const maxCents = cents("CARD_PAYMENT_MAX_USD", 100_000);
  if (minCents > maxCents) throw new SettingsError("CARD_PAYMENT_MIN_USD is more than CARD_PAYMENT_MAX_USD");

  const engineUrl = origin("ENGINE_URL", need("ENGINE_URL"));
  return {
    port: portOf(env),
    databaseUrl: need("DATABASE_URL"),
    engineUrl,
    enginePrivateUrl: env.ENGINE_PRIVATE_URL?.trim() ? origin("ENGINE_PRIVATE_URL", env.ENGINE_PRIVATE_URL.trim()) : engineUrl,
    clearinghouseToken: need("ENGINE_CLEARINGHOUSE_TOKEN"),
    stripeKey,
    stripeWebhookSecret,
    webhookUrl: webhookUrlOf(env.WEBHOOK_URL?.trim()),
    livemode,
    customersPay,
    minCents,
    maxCents,
  };
}
