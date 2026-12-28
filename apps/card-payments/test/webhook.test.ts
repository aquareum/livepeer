import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createCardServer } from "../src/server";
import { createPayments } from "../src/stripe";
import { createWebhook, webhookKey } from "../src/webhook";
import { fakeEngine, fakeStripe, listen } from "./fakes";

const ADDRESS = "https://acme.test/api/card-payments/webhook";
const STRIPE_KEY = "sk_test_1";

describe("the webhook the service makes for itself", () => {
  let stripe: Awaited<ReturnType<typeof fakeStripe>>;
  const log = vi.fn();
  let clock = 0;
  const payments = (webhookSecret: string | null = null) => createPayments({ key: STRIPE_KEY, webhookSecret, livemode: false, options: stripe.options });
  const webhook = (address: string | null = ADDRESS, byHand = false) => createWebhook({ payments: payments(), address, stripeKey: STRIPE_KEY, byHand, log, now: () => clock });

  beforeEach(async () => {
    log.mockClear();
    clock = 0;
    stripe = await fakeStripe();
  });
  afterEach(() => void stripe.server.close());

  it("is made once, for payments, refunds and disputes, at an address only Stripe is given", async () => {
    const made = webhook();
    expect(made.state()).toBe("trying");
    await made.ensure();
    await webhook().ensure();
    expect(made.state()).toBe("ready");
    expect(stripe.webhooks).toEqual([{ id: "we_1", url: `${ADDRESS}?key=${webhookKey(STRIPE_KEY)}`, status: "enabled", enabled_events: expect.arrayContaining(["checkout.session.completed", "charge.refunded", "charge.dispute.closed"]) }]);
    expect(webhookKey(STRIPE_KEY)).not.toContain(STRIPE_KEY);
    expect(JSON.stringify(log.mock.calls)).not.toContain(webhookKey(STRIPE_KEY));
  });

  it("takes over one that is there, and leaves everybody else's alone", async () => {
    const other = { id: "we_shop", url: "https://shop.test/hook", status: "enabled", enabled_events: ["charge.succeeded"] };
    stripe.webhooks.push({ ...other }, { id: "we_old", url: `${ADDRESS}?key=from-an-older-key`, status: "disabled", enabled_events: ["checkout.session.completed", "payout.paid"] });
    await webhook().ensure();
    expect(stripe.webhooks).toHaveLength(2);
    expect(stripe.webhooks[0]).toEqual(other);
    expect(stripe.webhooks[1]).toMatchObject({ url: `${ADDRESS}?key=${webhookKey(STRIPE_KEY)}`, status: "enabled", enabled_events: expect.arrayContaining(["payout.paid", "refund.failed"]) });
  });

  it("only adds what one made by hand doesn't listen for yet, and never makes one beside it", async () => {
    stripe.webhooks.push({ id: "we_hand", url: ADDRESS, status: "disabled", enabled_events: ["checkout.session.completed"] });
    const kept = webhook(ADDRESS, true);
    await kept.ensure();
    expect(kept.state()).toBe("by_hand");
    expect(stripe.webhooks[0]).toMatchObject({ url: ADDRESS, status: "disabled", enabled_events: expect.arrayContaining(["charge.refunded"]) });
    stripe.webhooks.length = 0;
    await webhook(ADDRESS, true).ensure();
    expect(stripe.webhooks).toEqual([]);
  });

  it("is tried again when the key may not make one, and says what is missing", async () => {
    stripe.refuseWebhooks.on = true;
    const made = webhook();
    await made.ensure();
    expect(made.state()).toBe("trying");
    expect(log).toHaveBeenCalledWith("error", expect.stringContaining("write Webhook Endpoints"), expect.anything());
    stripe.refuseWebhooks.on = false;
    await made.ensure();
    expect(made.state()).toBe("trying");
    clock += 5 * 60_000;
    await made.ensure();
    expect(made.state()).toBe("ready");
  });

  it("is put back when somebody deletes it or turns it off at Stripe", async () => {
    const made = webhook();
    await made.ensure();
    stripe.webhooks.length = 0;
    await made.ensure();
    expect(stripe.webhooks).toEqual([]);
    clock += 60 * 60_000;
    await made.ensure();
    expect(stripe.webhooks).toMatchObject([{ status: "enabled" }]);
    stripe.webhooks[0]!.status = "disabled";
    clock += 60 * 60_000;
    await made.ensure();
    expect(stripe.webhooks).toMatchObject([{ status: "enabled" }]);
  });

  it("isn't made where Stripe can't reach", async () => {
    const none = webhook(null);
    await none.ensure();
    expect([none.state(), stripe.webhooks]).toEqual(["off", []]);
  });

  it("is believed only at its own address, and then only that something happened", async () => {
    const notice = vi.fn(async () => undefined);
    const { engine } = fakeEngine();
    const server = createCardServer({ engine, payments: payments(), credit: { credit: vi.fn() }, reversal: { notice }, ready: async () => undefined, limits: { minCents: 500, maxCents: 100_000 }, customersPay: true, livemode: false, webhookKey: webhookKey(STRIPE_KEY), webhook: () => "ready", log });
    const url = `http://127.0.0.1:${await listen(server)}`;
    const send = async (search: string, body = stripe.reversal("pi_1").payload) => (await fetch(`${url}/stripe/webhook${search}`, { method: "POST", body })).status;
    expect(await Promise.all([send(""), send("?key="), send(`?key=${"0".repeat(64)}`)])).toEqual([400, 400, 400]);
    expect(notice).not.toHaveBeenCalled();
    expect(await send(`?key=${webhookKey(STRIPE_KEY)}`)).toBe(200);
    expect(notice).toHaveBeenCalledWith("pi_1");
    expect(await send(`?key=${webhookKey(STRIPE_KEY)}`, "not json")).toBe(400);
    expect(await (await fetch(`${url}/healthz`)).json()).toEqual({ ok: true, stripe: "test", webhook: "ready" });
    server.close();
  });
});
