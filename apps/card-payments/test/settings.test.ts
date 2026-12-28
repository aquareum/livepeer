import { describe, expect, it } from "vitest";

import { centsOfDecimal, decimalOfMicros, microsOfCents } from "../src/money";
import { readSettings, waitsForKey } from "../src/settings";

const env = { STRIPE_SECRET_KEY: "sk_test_1", TEST_PAYMENTS_ADD_FUNDS: "1", STRIPE_WEBHOOK_SECRET: "whsec_1", ENGINE_URL: "http://engine:8080", ENGINE_CLEARINGHOUSE_TOKEN: "lpk_1", DATABASE_URL: "postgres://db/card_payments" };

describe("settings", () => {
  it("are read, with the usual limits and one address for the engine", () => {
    expect(readSettings(env)).toMatchObject({ livemode: false, minCents: 500, maxCents: 100_000, enginePrivateUrl: "http://engine:8080", port: 8095 });
  });

  it("wait for a Stripe key only while there is none", () => {
    expect(waitsForKey({ ...env, STRIPE_SECRET_KEY: " " })).toBe(true);
    // A wrong one is said to be wrong.
    expect(waitsForKey({ ...env, STRIPE_SECRET_KEY: "pk_test_1" })).toBe(false);
  });

  it("don't let a test key add funds unless that is allowed by name", () => {
    expect(() => readSettings({ ...env, TEST_PAYMENTS_ADD_FUNDS: "" })).toThrow(/test key/);
    // Where the wallet is the instance's own, its Stripe key is all it takes.
    expect(readSettings({ ...env, TEST_PAYMENTS_ADD_FUNDS: "", STRIPE_WEBHOOK_SECRET: "", CUSTOMERS_PAY: "1" })).toMatchObject({ livemode: false, stripeWebhookSecret: null, webhookUrl: null });
  });

  it("know where Stripe can reach it, which is never this computer", () => {
    const at = (WEBHOOK_URL: string) => readSettings({ ...env, WEBHOOK_URL }).webhookUrl;
    expect(at("https://acme.test/api/card-payments/webhook")).toBe("https://acme.test/api/card-payments/webhook");
    expect(at("http://localhost:3000/api/card-payments/webhook")).toBeNull();
    expect(() => at("https://acme.test/webhook?key=1")).toThrow(/^WEBHOOK_URL/);
    expect(() => at("acme.test")).toThrow(/^WEBHOOK_URL/);
  });

  it("don't let a live key take money unless that is allowed by name", () => {
    expect(() => readSettings({ ...env, STRIPE_SECRET_KEY: "sk_live_1" })).toThrow(/real money/);
    expect(readSettings({ ...env, STRIPE_SECRET_KEY: "rk_live_1", TAKE_REAL_PAYMENTS: "1" }).livemode).toBe(true);
  });

  it.each([
    [{ STRIPE_SECRET_KEY: "pk_test_1" }, /STRIPE_SECRET_KEY/],
    [{ STRIPE_WEBHOOK_SECRET: "sk_test_1" }, /STRIPE_WEBHOOK_SECRET/],
    [{ ENGINE_URL: "http://user:secret@engine" }, /^ENGINE_URL has to be/],
    [{ CARD_PAYMENT_MIN_USD: "2000" }, /more than/],
    [{ DATABASE_URL: "" }, /DATABASE_URL is not set/],
  ])("say what is wrong, and never a value (%#)", (change, message) => {
    expect(() => readSettings({ ...env, ...change })).toThrow(message);
    expect(() => readSettings({ ...env, ...change })).not.toThrow(/secret@|sk_test_1/);
  });
});

describe("money", () => {
  it("goes from what someone asked for to what the clearinghouse is given with nothing lost", () => {
    expect(centsOfDecimal("7.5")).toBe(750);
    expect(centsOfDecimal("1e3")).toBeNull();
    expect(centsOfDecimal("-5")).toBeNull();
    expect(decimalOfMicros(microsOfCents(123_456))).toBe("1234.560000");
    expect(() => microsOfCents(0)).toThrow();
  });
});
