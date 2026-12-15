/**
 * PymtHouse, as this app's backend calls it: the calls an app whose prepaid balance lives at an M4
 * clearinghouse (`balance_authority=m4`) needs. Each authenticates as the app's machine-to-machine client
 * (HTTP Basic).
 *
 * - **Registering** a person makes them a user of the app at PymtHouse, which signing in there does not.
 * - A **router token** is a person's credential at the router, the builder-core work engine that serves the
 *   app owner's M4 tenant: jobs sent with it are paid from the person's allocation there, and the router's
 *   allowance read answers that allocation. PymtHouse mints one only for an active user of the app, and allots
 *   them and registers their payment route the first time.
 * - A **top-up checkout** is a Stripe Checkout for a person's prepaid credit. Once it is paid, PymtHouse funds
 *   the owner's grant and the person's allocation, whether or not this app is running.
 *
 * Nothing here knows about credits: the provider (`pymthouse.ts`) maps those.
 */

export interface PymthouseConfig {
  /** PymtHouse's origin, e.g. https://pymthouse.example. */
  url: string;
  /** The app's id at PymtHouse (`app_…`): the `{clientId}` in Builder API paths. */
  clientId: string;
  /** The app's machine-to-machine client (`m2m_…`) and its secret: the Basic credential. */
  m2mClientId: string;
  m2mClientSecret: string;
  /** The router's token audience (PymtHouse's `ROUTER_TOKEN_AUDIENCE`, the router's `LPB_JWT_AUDIENCE`). */
  routerAudience: string;
}

/** What PymtHouse answered when it refused a call. `code` is its error code, when it gave one. */
export class PymthouseError extends Error {
  readonly status: number;
  readonly code: string | null;
  constructor(status: number, code: string | null, message: string) {
    super(message);
    this.name = "PymthouseError";
    this.status = status;
    this.code = code;
  }
}

export interface TopUpCheckout {
  checkoutUrl: string;
  sessionId: string;
  amountUsdMicros: string;
}

export interface RouterToken {
  token: string;
  /** Unix milliseconds. */
  expiresAt: number;
}

/** A card PymtHouse keeps for a person, on the app's Stripe account. */
export interface PymthousePaymentMethod {
  id: string;
  type: string;
  brand: string | null;
  last4: string | null;
  expMonth: number | null;
  expYear: number | null;
  isDefault: boolean;
}

export interface PymthouseClient {
  /**
   * Makes a person a user of the app, by their id at this app. Doing it again changes nothing: someone the app's
   * owner deactivated at PymtHouse stays deactivated.
   */
  registerPerson(externalUserId: string): Promise<void>;
  /** A router token for one person, named by their id at this app (`external_user_id`). */
  mintRouterToken(externalUserId: string): Promise<RouterToken>;
  /** A Stripe Checkout for a person's top-up. `amountUsd` is dollars with at most two decimals. */
  createTopUpCheckout(input: { externalUserId: string; amountUsd: string; successUrl: string; cancelUrl: string }): Promise<TopUpCheckout>;
  /** A person's cards. */
  listPaymentMethods(externalUserId: string): Promise<PymthousePaymentMethod[]>;
  /** A setup-only Stripe Checkout that adds a card for the person and charges nothing. */
  createPaymentMethodCheckout(input: { externalUserId: string; successUrl: string; cancelUrl: string }): Promise<{ checkoutUrl: string }>;
  setDefaultPaymentMethod(externalUserId: string, paymentMethodId: string): Promise<void>;
  removePaymentMethod(externalUserId: string, paymentMethodId: string): Promise<void>;
}

/** PymtHouse decodes each half of the Basic credential as a URL component. */
const basic = (id: string, secret: string) => `Basic ${Buffer.from(`${encodeURIComponent(id)}:${encodeURIComponent(secret)}`).toString("base64")}`;

const TIMEOUT_MS = 10_000;

/** PymtHouse's refusal, in words that hold no credential. A 404 from the Builder API also means a credential that isn't this app's. */
async function refusal(response: Response, what: string): Promise<PymthouseError> {
  const answer = (await response.json().catch(() => ({}))) as { error?: unknown; code?: unknown; error_description?: unknown; detail?: unknown };
  const code = typeof answer.code === "string" ? answer.code : typeof answer.error === "string" && typeof answer.error_description === "string" ? answer.error : null;
  // OAuth's shape, problem details (RFC 9457), or the Builder API's plain `error`.
  const said = [answer.error_description, answer.detail, answer.error].find((words) => typeof words === "string") ?? `HTTP ${response.status}`;
  const detail = response.status === 404 ? "the app or its M2M credential was not recognised" : said;
  return new PymthouseError(response.status, code, `PymtHouse refused ${what}: ${detail}`);
}

export function createPymthouseClient(config: PymthouseConfig): PymthouseClient {
  const authorization = basic(config.m2mClientId, config.m2mClientSecret);
  const app = `/api/v1/apps/${encodeURIComponent(config.clientId)}`;
  const cards = (externalUserId: string) => `${app}/users/${encodeURIComponent(externalUserId)}/payment-methods`;

  /** A Builder API call with the M2M credential: JSON in and out. */
  const call = async <T>(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, what: string, body?: unknown): Promise<T> => {
    const response = await fetch(new URL(path, config.url), {
      method,
      headers: { Authorization: authorization, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw await refusal(response, what);
    return (await response.json()) as T;
  };

  return {
    async registerPerson(externalUserId) {
      await call("POST", `${app}/users`, "to register a person", { externalUserId });
    },

    async mintRouterToken(externalUserId) {
      const form = new URLSearchParams({ grant_type: "client_credentials", resource: config.routerAudience, external_user_id: externalUserId });
      const response = await fetch(new URL("/api/v1/oidc/token", config.url), {
        method: "POST",
        headers: { Authorization: authorization, "content-type": "application/x-www-form-urlencoded" },
        body: form,
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw await refusal(response, "a router token");
      const answer = (await response.json()) as { access_token?: unknown; expires_in?: unknown };
      if (typeof answer.access_token !== "string" || typeof answer.expires_in !== "number") {
        throw new PymthouseError(response.status, null, "PymtHouse answered a router token request without a token");
      }
      return { token: answer.access_token, expiresAt: Date.now() + answer.expires_in * 1000 };
    },

    async createTopUpCheckout({ externalUserId, amountUsd, successUrl, cancelUrl }) {
      const response = await fetch(new URL(`${app}/billing/wallet/top-up`, config.url), {
        method: "POST",
        headers: { Authorization: authorization, "content-type": "application/json" },
        body: JSON.stringify({ amountUsd, externalUserId, successUrl, cancelUrl }),
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw await refusal(response, "a top-up checkout");
      const answer = (await response.json()) as { checkoutUrl: string; sessionId: string; amountUsdMicros: string | number };
      return { checkoutUrl: answer.checkoutUrl, sessionId: answer.sessionId, amountUsdMicros: String(answer.amountUsdMicros) };
    },

    async listPaymentMethods(externalUserId) {
      return (await call<{ paymentMethods: PymthousePaymentMethod[] }>("GET", cards(externalUserId), "the payment methods")).paymentMethods;
    },
    async createPaymentMethodCheckout({ externalUserId, successUrl, cancelUrl }) {
      const answer = await call<{ checkoutUrl: string }>("POST", cards(externalUserId), "a payment method checkout", { successUrl, cancelUrl });
      return { checkoutUrl: answer.checkoutUrl };
    },
    async setDefaultPaymentMethod(externalUserId, paymentMethodId) {
      await call("PATCH", cards(externalUserId), "a default payment method", { paymentMethodId });
    },
    async removePaymentMethod(externalUserId, paymentMethodId) {
      await call("DELETE", cards(externalUserId), "removing a payment method", { paymentMethodId });
    },
  };
}

/** Each person's router token, minted when first asked for and kept until shortly before it expires. */
export interface RouterTokens {
  tokenFor(externalUserId: string): Promise<string>;
  forget(externalUserId: string): void;
}

/** A token is not handed out in its last minute, so a call made with it does not arrive expired. */
const RENEW_BEFORE_MS = 60_000;

export function createRouterTokens(client: Pick<PymthouseClient, "mintRouterToken">, now: () => number = Date.now): RouterTokens {
  const kept = new Map<string, RouterToken>();
  // One mint per person at a time: concurrent requests for the same person share it.
  const minting = new Map<string, Promise<RouterToken>>();

  return {
    async tokenFor(externalUserId) {
      const held = kept.get(externalUserId);
      if (held && held.expiresAt - RENEW_BEFORE_MS > now()) return held.token;
      let pending = minting.get(externalUserId);
      if (!pending) {
        pending = client.mintRouterToken(externalUserId).finally(() => minting.delete(externalUserId));
        minting.set(externalUserId, pending);
      }
      const fresh = await pending;
      kept.set(externalUserId, fresh);
      return fresh.token;
    },
    forget(externalUserId) {
      kept.delete(externalUserId);
    },
  };
}
