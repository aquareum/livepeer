import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

import { PaymentChanged, type Credit, type Log } from "./credit";
import { EngineUnreachable, type Engine, type Tenant } from "./engine";
import { centsOfDecimal, decimalOfCents, microsOfDecimal } from "./money";
import type { Reversal } from "./reversal";
import type { PaymentRow } from "./store";
import { sameKey, type WebhookState } from "./webhook";
import { BadSignature, StripeRefused, type Checkout, type Payments, type Sale } from "./stripe";

const LARGEST_REQUEST = 8 * 1024;
/** Stripe's messages carry the whole checkout. */
const LARGEST_MESSAGE = 512 * 1024;

export interface ServerDeps {
  engine: Pick<Engine, "tenantOf" | "givesCredit">;
  payments: Payments;
  credit: Pick<Credit, "credit">;
  reversal: Pick<Reversal, "notice">;
  /** Rejects when the database can't be asked. */
  ready: () => Promise<void>;
  limits: { minCents: number; maxCents: number };
  /** Whether a tenant's customers may pay here, into the tenant's own Stripe account. */
  customersPay: boolean;
  livemode: boolean;
  /** What is in the address of the webhook this service made for itself. Null where one was made by hand, whose messages are checked by their signature. */
  webhookKey: string | null;
  webhook: () => WebhookState;
  log: Log;
}

class Refusal extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function answer(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" });
  response.end(JSON.stringify(body));
}

/** What answers until there is a Stripe key: it is well, and takes no payments. */
export function createWaitingServer(): Server {
  return createServer({ requestTimeout: 30_000, headersTimeout: 10_000 }, (request, response) => {
    if (request.method === "GET" && request.url === "/healthz") return answer(response, 200, { ok: true, waiting: "stripe_key" });
    // Nothing sent here is read.
    response.setHeader("connection", "close");
    answer(response, 503, { error: "Card payments aren't set up yet.", code: "not_set_up" });
  });
}

const usd = (cents: number) => ({ amount: decimalOfCents(cents), currency: "USD" });

async function bodyOf(request: IncomingMessage, largest: number): Promise<Buffer> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > largest) throw new Refusal(413, "too_large", "That is more than this takes.");
    parts.push(part);
  }
  return Buffer.concat(parts);
}

/** Where a payer may be sent back to: any page over https, or one on the payer's own computer. */
function returnUrlOf(value: unknown): URL {
  try {
    const url = new URL(String(value));
    const own = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || url.hostname.endsWith(".localhost");
    if (typeof value === "string" && value.length <= 2000 && !url.username && !url.password && (url.protocol === "https:" || (url.protocol === "http:" && own))) return url;
  } catch {
    // Said below.
  }
  throw new Refusal(422, "bad_return_url", "return_url has to be an https address, or http on localhost.");
}

/** What the payer is told of a checkout. `needs_person` is money taken and not added, which nobody should pay again for, or was refunded after that. */
const standing = (checkout: Checkout, row: PaymentRow | null): "unpaid" | "expired" | "adding" | "added" | "needs_person" =>
  checkout.state !== "paid" ? checkout.state : row?.state === "added" ? "added" : row?.state === "needs_person" || row?.state === "refunded" ? "needs_person" : "adding";

export function createCardServer({ engine, payments, credit, reversal, ready, limits, customersPay, livemode, webhookKey, webhook, log }: ServerDeps): Server {
  const keyOf = (request: IncomingMessage): string => /^Bearer (\S{1,500})$/.exec(request.headers.authorization ?? "")?.[1] ?? "";
  const tenantFor = async (request: IncomingMessage): Promise<Tenant> => {
    const key = keyOf(request);
    const tenant = key ? await engine.tenantOf(key) : null;
    if (!tenant) throw new Refusal(401, "not_authenticated", "Send a key of the tenant whose funds this is about.");
    return tenant;
  };

  /** What a customer gets for their payment. It is given out of the tenant's funds, so only the tenant's admin may say, and no more than it has. */
  const saleOf = async (request: IncomingMessage, tenant: Tenant, asked: unknown): Promise<Sale> => {
    // Where the Stripe account is the clearinghouse's, a customer's money would reach the wrong people.
    if (!customersPay) throw new Refusal(403, "customers_cannot_pay", "Customers can't pay here. CUSTOMERS_PAY=1 allows it, where the Stripe account is the tenant's own.");
    if (!(await engine.givesCredit(keyOf(request)))) throw new Refusal(403, "not_allowed", "Only a tenant's admin key may sell to its customers.");
    const { account_id: accountId, adds, label } = (asked ?? {}) as { account_id?: unknown; adds?: { amount?: unknown; currency?: unknown }; label?: unknown };
    const addsUsdMicros = adds?.currency === "USD" ? microsOfDecimal(adds.amount) : null;
    if (typeof accountId !== "string" || !/^[\x21-\x7e]{1,200}$/.test(accountId) || addsUsdMicros === null || typeof label !== "string" || !label.trim() || label.length > 100) {
      throw new Refusal(422, "bad_customer", "customer has to have an account_id, what it adds in US dollars, and a label of up to 100 characters.");
    }
    if (addsUsdMicros > tenant.freeUsdMicros) throw new Refusal(409, "not_covered", "The tenant's funds don't cover this. Nothing was charged.");
    return { accountId, addsUsdMicros, label: label.trim() };
  };

  const start = async (request: IncomingMessage) => {
    const tenant = await tenantFor(request);
    let input: { amount?: { amount?: unknown; currency?: unknown }; return_url?: unknown; request_ref?: unknown; customer?: unknown } | null;
    try {
      input = JSON.parse((await bodyOf(request, LARGEST_REQUEST)).toString("utf8")) as typeof input;
    } catch (error) {
      if (error instanceof Refusal) throw error;
      input = null;
    }
    const amountCents = input?.amount?.currency === "USD" ? centsOfDecimal(input.amount.amount) : null;
    if (amountCents === null) throw new Refusal(422, "bad_amount", "amount has to be US dollars and cents, such as 50.00.");
    if (amountCents < limits.minCents || amountCents > limits.maxCents) throw new Refusal(422, "amount_out_of_range", `The amount has to be from $${decimalOfCents(limits.minCents)} to $${decimalOfCents(limits.maxCents)}.`);
    const requestRef = input?.request_ref;
    if (typeof requestRef !== "string" || !/^[\w-]{8,100}$/.test(requestRef)) throw new Refusal(422, "bad_request_ref", "request_ref has to be 8 to 100 letters, digits, dashes or underscores.");
    const returnUrl = returnUrlOf(input?.return_url);
    const sale = input?.customer === undefined ? undefined : await saleOf(request, tenant, input.customer);
    const checkout = await payments.open({ tenant, amountCents, returnUrl, requestRef, ...(sale ? { sale } : {}) });
    log("info", "checkout opened", { checkout: checkout.id, tenant: tenant.id });
    return checkout;
  };

  /** Asks Stripe, and adds the payment if it is paid: a payer who is back needn't wait for Stripe's message. */
  const read = async (request: IncomingMessage, id: string) => {
    const tenant = await tenantFor(request);
    const checkout = await payments.read(id);
    if (!checkout || checkout.tenantId !== tenant.id) throw new Refusal(404, "not_found", "There is no such payment.");
    const row = checkout.state === "paid" ? await credit.credit(checkout.payment) : null;
    return { id, state: standing(checkout, row), amount: usd(checkout.amountCents), account_id: checkout.accountId };
  };

  const hear = async (request: IncomingMessage) => {
    const signature = request.headers["stripe-signature"];
    if (webhookKey && !sameKey(new URL(request.url ?? "/", "http://card-payments").searchParams.get("key"), webhookKey)) throw new BadSignature("This isn't the address Stripe was given");
    const body = await bodyOf(request, LARGEST_MESSAGE);
    const message = webhookKey ? payments.messageAt(body) : payments.messageIn(body, typeof signature === "string" ? signature : "");
    if (message?.about === "reversal") {
      await reversal.notice(message.paymentIntentId);
      return { received: true };
    }
    const checkout = message ? await payments.read(message.checkoutId) : null;
    // Another kind of message, or something else sold on the same Stripe account.
    if (checkout?.state !== "paid") return { received: true };
    const { state } = await credit.credit(checkout.payment);
    // Written down, so it is tried again from here: Stripe has nothing more to tell.
    return { received: true, state };
  };

  const route = async (request: IncomingMessage): Promise<{ status: number; body: unknown }> => {
    const { pathname } = new URL(request.url ?? "/", "http://card-payments");
    const asked = `${request.method} ${pathname}`;
    if (asked === "GET /healthz") {
      await ready();
      return { status: 200, body: { ok: true, stripe: livemode ? "live" : "test", webhook: webhook() } };
    }
    if (asked === "GET /v1/card-payments") {
      await tenantFor(request);
      return { status: 200, body: { min: usd(limits.minCents), max: usd(limits.maxCents), test: !livemode } };
    }
    if (asked === "POST /v1/card-payments") return { status: 201, body: await start(request) };
    const one = request.method === "GET" ? /^\/v1\/card-payments\/(cs_\w{1,200})$/.exec(pathname)?.[1] : undefined;
    if (one) return { status: 200, body: await read(request, one) };
    if (asked === "POST /stripe/webhook") return { status: 200, body: await hear(request) };
    throw new Refusal(404, "not_found", "There is nothing here.");
  };

  const refusalOf = (error: unknown): Refusal => {
    if (error instanceof Refusal) return error;
    if (error instanceof BadSignature) return new Refusal(400, "bad_signature", error.message);
    if (error instanceof EngineUnreachable) return new Refusal(503, "engine_unavailable", "The clearinghouse didn't answer. Try again.");
    if (error instanceof StripeRefused) return new Refusal(502, "stripe_unavailable", "Stripe didn't take that. Try again.");
    if (error instanceof PaymentChanged) return new Refusal(409, "payment_changed", "This payment doesn't match what was recorded. Contact whoever runs the clearinghouse.");
    return new Refusal(500, "internal", "Something went wrong here. Try again.");
  };

  return createServer({ requestTimeout: 30_000, headersTimeout: 10_000 }, (request, response) => {
    route(request).then(
      ({ status, body }) => answer(response, status, body),
      (error: unknown) => {
        const refusal = refusalOf(error);
        // Only the kind of error: its words can hold an address or what someone sent.
        if (refusal.status >= 500 || error instanceof PaymentChanged) log("error", "request failed", { path: new URL(request.url ?? "/", "http://card-payments").pathname.slice(0, 100), code: refusal.code, reason: error instanceof StripeRefused || error instanceof EngineUnreachable || error instanceof PaymentChanged ? error.message : error instanceof Error ? error.name : "unknown" });
        // What is left of a request that was too large isn't read.
        if (refusal.status === 413) response.setHeader("connection", "close");
        answer(response, refusal.status, { error: refusal.message, code: refusal.code });
      },
    );
  });
}
