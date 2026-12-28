import type { Server } from "node:http";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createCredit } from "../src/credit";
import { EngineUnreachable } from "../src/engine";
import { createCardServer, createWaitingServer } from "../src/server";
import { createPayments } from "../src/stripe";
import { WEBHOOK_SECRET, fakeEngine, fakeStripe, listen, testStore } from "./fakes";

const TENANT = "tenant_acme";
const KEY = `lpk_${TENANT}`;

describe("before there is a Stripe key", () => {
  it("is well, and takes nothing", async () => {
    const waiting = createWaitingServer();
    const url = `http://127.0.0.1:${await listen(waiting)}`;
    expect((await fetch(`${url}/healthz`)).status).toBe(200);
    for (const path of ["/v1/card-payments", "/stripe/webhook"]) {
      const answer = await fetch(url + path, { method: "POST", body: "{}" });
      expect([answer.status, await answer.json()]).toEqual([503, { error: "Card payments aren't set up yet.", code: "not_set_up" }]);
    }
    waiting.close();
  });
});

describe("taking a card payment", () => {
  let stripe: Awaited<ReturnType<typeof fakeStripe>>;
  let clearinghouse: ReturnType<typeof fakeEngine>;
  let database: Awaited<ReturnType<typeof testStore>>;
  let server: Server;
  let url: string;
  let clock: Date;
  let credit: ReturnType<typeof createCredit>;
  const log = vi.fn();

  beforeAll(async () => {
    database = await testStore();
  });
  afterAll(() => database.client.close());
  beforeEach(async () => {
    await database.client.exec("truncate card_payments");
    log.mockClear();
    clock = new Date("2026-12-28T12:00:00Z");
    stripe = await fakeStripe();
    clearinghouse = fakeEngine();
    credit = createCredit({ store: database.store, engine: clearinghouse.engine, log, now: () => clock });
    const payments = createPayments({ key: "sk_test_1", webhookSecret: WEBHOOK_SECRET, livemode: false, options: stripe.options });
    server = createCardServer({ engine: clearinghouse.engine, payments, credit, ready: async () => undefined, limits: { minCents: 500, maxCents: 100_000 }, customersPay: true, livemode: false, log });
    url = `http://127.0.0.1:${await listen(server)}`;
  });
  afterEach(async () => {
    server.close();
    stripe.server.close();
  });

  const start = (change: Record<string, unknown> = {}, key = KEY) =>
    fetch(`${url}/v1/card-payments`, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: JSON.stringify({ amount: { amount: "50.00", currency: "USD" }, return_url: "https://acme.test/console/funding?a=1", request_ref: "press-0001", ...change }) });
  const started = async () => ((await (await start()).json()) as { id: string }).id;
  const read = async (id: string, key = KEY) => {
    const response = await fetch(`${url}/v1/card-payments/${id}`, { headers: { Authorization: `Bearer ${key}` } });
    return { status: response.status, body: (await response.json()) as { state?: string; amount?: unknown } };
  };
  const hear = async ({ payload, signature }: { payload: string; signature: string }) => {
    const response = await fetch(`${url}/stripe/webhook`, { method: "POST", headers: { "stripe-signature": signature }, body: payload });
    return { status: response.status, body: (await response.json()) as { state?: string } };
  };

  it("opens a page to pay on, for the amount and the tenant whose key asked", async () => {
    const response = await start();
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: "cs_test_1", url: "https://checkout.stripe.test/cs_test_1" });
    const asked = Object.fromEntries(stripe.requests[0]!);
    expect(asked).toMatchObject({
      "allowed_payment_method_types[0]": "card",
      "line_items[0][price_data][unit_amount]": "5000",
      "metadata[tenant_id]": TENANT,
      "payment_intent_data[metadata][tenant_id]": TENANT,
      success_url: "https://acme.test/console/funding?a=1&card_payment={CHECKOUT_SESSION_ID}",
      cancel_url: "https://acme.test/console/funding?a=1",
    });
  });

  it("gives the same page when one press is sent twice", async () => {
    expect(await started()).toBe(await started());
    expect(stripe.sessions.size).toBe(1);
  });

  it.each([
    ["no tenant's key", {}, "lpk_other", 401],
    ["too little", { amount: { amount: "4.99", currency: "USD" } }, KEY, 422],
    ["too much", { amount: { amount: "1000.01", currency: "USD" } }, KEY, 422],
    ["part of a cent", { amount: { amount: "50.001", currency: "USD" } }, KEY, 422],
    ["another currency", { amount: { amount: "50.00", currency: "EUR" } }, KEY, 422],
    ["a return address that isn't https", { return_url: "http://acme.test/" }, KEY, 422],
    ["a return address that runs code", { return_url: "javascript:alert(1)" }, KEY, 422],
    ["no reference", { request_ref: "" }, KEY, 422],
  ])("refuses %s, and asks Stripe for nothing", async (_what, change, key, status) => {
    expect((await start(change, key)).status).toBe(status);
    expect(stripe.requests).toHaveLength(0);
  });

  it("adds a payment once, when Stripe says so twice and the payer comes back as well", async () => {
    const id = await started();
    expect((await read(id)).body.state).toBe("unpaid");
    stripe.pay(id);
    const message = stripe.message(id);
    const answers = await Promise.all([hear(message), hear(message), read(id)]);
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect((await read(id)).body).toEqual({ id, state: "added", amount: { amount: "50.00", currency: "USD" }, account_id: null });
    expect(await hear(message)).toMatchObject({ status: 200, body: { state: "added" } });
    expect(clearinghouse.funds(TENANT)).toBe(50_000_000n);
    expect(new Set(clearinghouse.asked)).toEqual(new Set([`owner-grant:v1:sbx:platform:pi_${id}`]));
  });

  it("adds a payment when the payer never comes back", async () => {
    const id = await started();
    stripe.pay(id);
    await hear(stripe.message(id));
    expect(clearinghouse.funds(TENANT)).toBe(50_000_000n);
  });

  it("adds a payment when Stripe's message never comes", async () => {
    const id = await started();
    stripe.pay(id);
    expect((await read(id)).body.state).toBe("added");
  });

  it("refuses a message that isn't signed by Stripe, or was signed long ago", async () => {
    const id = await started();
    stripe.pay(id);
    expect((await hear(stripe.message(id, { secret: "whsec_other" }))).status).toBe(400);
    expect((await hear({ ...stripe.message(id), signature: "" })).status).toBe(400);
    expect((await hear(stripe.message(id, { timestamp: Math.floor(Date.now() / 1000) - 3600 }))).status).toBe(400);
    expect(clearinghouse.asked).toHaveLength(0);
  });

  it("believes what Stripe keeps, not what a message says", async () => {
    const id = await started();
    expect((await hear(stripe.message(id))).status).toBe(200);
    expect(clearinghouse.asked).toHaveLength(0);
  });

  it.each([
    ["something else sold on the same account", { metadata: { tenant_id: TENANT, amount_usd: "50.00" } }],
    ["a payment of another amount than was asked for", { amount_total: 100 }],
    ["a payment in another currency", { currency: "eur" }],
    ["a payment from Stripe's other mode", { livemode: true }],
  ])("adds nothing for %s", async (_what, change) => {
    const id = await started();
    stripe.pay(id, change);
    expect((await hear(stripe.message(id))).status).toBe(200);
    expect((await read(id)).status).toBe(404);
    expect(clearinghouse.asked).toHaveLength(0);
  });

  it("doesn't show one tenant another's payment", async () => {
    const id = await started();
    stripe.pay(id);
    expect((await read(id, "lpk_tenant_other")).status).toBe(404);
    expect(clearinghouse.asked).toHaveLength(0);
  });

  it("keeps trying by itself when the clearinghouse doesn't answer, and still adds it once", async () => {
    const id = await started();
    stripe.pay(id);
    clearinghouse.next.push("lost", { kind: "later", detail: "The engine answered 503" });
    expect(await hear(stripe.message(id))).toMatchObject({ status: 200, body: { state: "retry_due" } });
    expect(await credit.retryDue()).toBe(0);
    clock = new Date(clock.getTime() + 31_000);
    expect(await credit.retryDue()).toBe(1);
    clock = new Date(clock.getTime() + 31_000);
    expect(await credit.retryDue()).toBe(0);
    clock = new Date(clock.getTime() + 60_000);
    expect(await credit.retryDue()).toBe(1);
    expect((await read(id)).body.state).toBe("added");
    expect(clearinghouse.funds(TENANT)).toBe(50_000_000n);
  });

  it("isn't slowed down by a page that keeps asking while the clearinghouse is away", async () => {
    const id = await started();
    clearinghouse.next.push({ kind: "later", detail: "The engine didn't answer" });
    stripe.pay(id);
    for (let asked = 0; asked < 10; asked++) expect((await read(id)).body.state).toBe("adding");
    expect(clearinghouse.asked).toHaveLength(1);
    clock = new Date(clock.getTime() + 31_000);
    expect((await read(id)).body.state).toBe("added");
  });

  it("finishes what a worker that stopped halfway had begun", async () => {
    const payment = { livemode: false, paymentIntentId: "pi_left", checkoutId: "cs_test_left", tenantId: TENANT, accountId: null, amountUsdMicros: 5_000_000n, addsUsdMicros: 5_000_000n };
    await database.store.open(payment, clock, new Date(clock.getTime() + 30_000));
    expect(await database.store.take(payment, clock, new Date(clock.getTime() + 60_000))).not.toBeNull();
    clock = new Date(clock.getTime() + 45_000);
    expect(await credit.retryDue()).toBe(0);
    clock = new Date(clock.getTime() + 20_000);
    expect(await credit.retryDue()).toBe(1);
    expect(clearinghouse.funds(TENANT)).toBe(5_000_000n);
  });

  it("leaves a payment the clearinghouse refuses for a person, who can try it again", async () => {
    const id = await started();
    stripe.pay(id);
    clearinghouse.next.push({ kind: "refused", detail: "The engine answered 404 (not_found)" });
    await hear(stripe.message(id));
    expect((await read(id)).body.state).toBe("needs_person");
    clock = new Date(clock.getTime() + 86_400_000);
    expect(await credit.retryDue()).toBe(0);
    expect(await database.store.notAdded()).toMatchObject([{ paymentIntentId: `pi_${id}`, lastError: "The engine answered 404 (not_found)" }]);
    expect(await credit.retry({ livemode: false, paymentIntentId: `pi_${id}` })).toMatchObject({ state: "added" });
    expect(clearinghouse.funds(TENANT)).toBe(50_000_000n);
  });

  describe("from a tenant's customer", () => {
    const customer = (change: Record<string, unknown> = {}) => ({ customer: { account_id: "person-1", adds: { amount: "38.461539", currency: "USD" }, label: "5,000 credits", ...change } });
    const ADMIN = `${KEY}_admin`;

    it("adds what the tenant said it buys to that customer alone, once, and nothing to the tenant's funds", async () => {
      const { id } = (await (await start(customer(), ADMIN)).json()) as { id: string };
      expect(stripe.requests[0]!.get("line_items[0][price_data][product_data][name]")).toBe("5,000 credits");
      stripe.pay(id);
      await Promise.all([hear(stripe.message(id)), hear(stripe.message(id)), read(id)]);
      expect((await read(id)).body).toEqual({ id, state: "added", amount: { amount: "50.00", currency: "USD" }, account_id: "person-1" });
      expect(clearinghouse.funds(`${TENANT}/person-1`)).toBe(38_461_539n);
      expect(clearinghouse.funds(TENANT)).toBe(0n);
      expect(new Set(clearinghouse.asked)).toEqual(new Set([`customer-credit:v1:sbx:platform:pi_${id}`]));
    });

    it("refuses a key that only reads, since what is added is whatever its holder says", async () => {
      expect((await start(customer())).status).toBe(403);
      expect(stripe.requests).toHaveLength(0);
    });

    it("refuses where the Stripe account isn't the tenant's own", async () => {
      const other = createCardServer({ engine: clearinghouse.engine, payments: createPayments({ key: "sk_test_x", webhookSecret: WEBHOOK_SECRET, livemode: false }), credit, ready: async () => undefined, limits: { minCents: 500, maxCents: 100_000 }, customersPay: false, livemode: false, log });
      const address = await listen(other);
      const response = await fetch(`http://127.0.0.1:${address}/v1/card-payments`, { method: "POST", headers: { Authorization: `Bearer ${ADMIN}` }, body: JSON.stringify({ amount: { amount: "50", currency: "USD" }, return_url: "https://acme.test/", request_ref: "press-0001", ...customer() }) });
      expect([response.status, ((await response.json()) as { code: string }).code]).toEqual([403, "customers_cannot_pay"]);
      other.close();
    });

    it("takes no money for what the tenant's funds don't cover", async () => {
      const response = await start(customer({ adds: { amount: "100.000001", currency: "USD" } }), ADMIN);
      expect([response.status, ((await response.json()) as { code: string }).code]).toEqual([409, "not_covered"]);
      expect(stripe.requests).toHaveLength(0);
    });

    it.each([[{ account_id: "" }], [{ account_id: "two words" }], [{ adds: { amount: "0", currency: "USD" } }], [{ adds: { amount: "-1", currency: "USD" } }], [{ adds: { amount: "1", currency: "EUR" } }], [{ label: " " }]])("refuses %j", async (change) => {
      expect((await start(customer(change), ADMIN)).status).toBe(422);
    });

    it("gives two customers who send the same reference a page each", async () => {
      const ids = await Promise.all(["person-1", "person-2"].map(async (account_id) => ((await (await start(customer({ account_id }), ADMIN)).json()) as { id: string }).id));
      expect(new Set(ids).size).toBe(2);
    });
  });

  it("says when the engine or Stripe doesn't answer, and not in their words", async () => {
    vi.spyOn(clearinghouse.engine, "tenantOf").mockRejectedValueOnce(new EngineUnreachable("connect ECONNREFUSED 10.0.0.1"));
    const response = await start();
    expect([response.status, ((await response.json()) as { error: string }).error]).toEqual([503, "The clearinghouse didn't answer. Try again."]);
    stripe.server.closeAllConnections();
    stripe.server.close();
    expect((await start()).status).toBe(502);
  });

  it("says what may be paid, and that it is a test", async () => {
    const response = await fetch(`${url}/v1/card-payments`, { headers: { Authorization: `Bearer ${KEY}` } });
    expect(await response.json()).toEqual({ min: { amount: "5.00", currency: "USD" }, max: { amount: "1000.00", currency: "USD" }, test: true });
    expect((await fetch(`${url}/v1/card-payments`)).status).toBe(401);
    expect((await fetch(`${url}/nothing`)).status).toBe(404);
  });
});
