import { beforeEach, describe, expect, it, vi } from "vitest";

import { CardPaymentsError, balanceInCredits, createApiClient, creditCover, creditsFor, debitedCredits, memoryGenerations, wholesaleOf, type CardPayment, type MarkupRule, type PaymentProvider } from "./index";

const pricing: MarkupRule = { creditsPerUsd: 100, default: 1.3, perApp: {}, keptBack: true };
const usd = (amount: string) => ({ amount, currency: "USD" });

describe("a markup kept back when credits are bought", () => {
  it("gives $10 of credits less than $10 of the network's work, and charges jobs so that it comes out even", () => {
    expect(wholesaleOf(1000, pricing)).toBe("7.692308");
    expect(balanceInCredits({ available: usd("7.692308") }, pricing)).toBe(1000);
    // A dollar of the network's work costs a customer $1.30, as the price they are quoted says.
    expect([debitedCredits(1, pricing), creditsFor(1, "any", pricing)]).toEqual([130, 130]);
    expect(balanceInCredits({ available: usd("6.692308") }, pricing)).toBe(870);
  });

  it("never sells credits that aren't all there", () => {
    for (const markup of [1, 1.1, 1.3, 1.37, 2, 3.33]) {
      const rule = { ...pricing, default: markup };
      for (let credits = 500; credits <= 100_000; credits += 1237) expect(balanceInCredits({ available: usd(wholesaleOf(credits, rule)) }, rule)).toBe(credits);
    }
  });

  it("changes nothing where it isn't kept back", () => {
    const { keptBack: _, ...usual } = pricing;
    expect([debitedCredits(1, usual), wholesaleOf(1000, usual)]).toEqual([100, "10.000000"]);
  });
});

describe("what there is to pay for the credit customers hold", () => {
  const grants = [{ allocated: usd("60"), spent: usd("20") }];
  it("says what is held, what is free to sell and what is short", () => {
    expect(creditCover(grants, 100)).toEqual({ held_usd: 40, free_usd: 60, short_usd: 0 });
    expect(creditCover(grants, 25)).toEqual({ held_usd: 40, free_usd: 0, short_usd: 15 });
  });
});

describe("buying credits by card", () => {
  const start = vi.fn<PaymentProvider["cards"]["start"]>();
  const read = vi.fn<PaymentProvider["cards"]["read"]>();
  const sales = { limits: async () => ({ min: usd("5.00"), max: usd("1000.00"), test: true }), start, read };
  let allowance: { status: string; body: object } | null;
  const user = { id: "person-1", name: "Jo" };
  const client = (more: object = {}) =>
    createApiClient({ engine: { url: "http://engine.test" }, builderKey: "lpk_person", env: {}, user, pricing, sales, origin: async () => "https://acme.test", ...more });
  const buy = (change: object = {}) => client().startPurchase({ amount: usd("10.00"), returnPath: "/studio/settings/plan", operationRef: "press-1", ...change });

  beforeEach(() => {
    start.mockReset().mockResolvedValue({ id: "cs_1", url: "https://checkout.test/1" });
    read.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    allowance = { status: "active", body: { granted: usd("10"), spent: usd("2"), available: usd("8") } };
    vi.stubGlobal("fetch", async () => (allowance ? Response.json({ allocation_id: "a1", status: allowance.status, ...allowance.body }) : new Response("{}", { status: 404 })));
  });

  it("offers amounts within the limits, at one rate, and none of the sample plans", async () => {
    const { data, source } = await client().getAccount();
    expect(source).toBe("live");
    expect(data.packs.map(({ price, credits }) => [price.amount, credits])).toEqual([["10.00", 1000], ["25.00", 2500], ["50.00", 5000], ["100.00", 10000]]);
    expect(data).toMatchObject({ plan: null, plans: [], by_card: { test: true }, top_up: { credits_per_usd: 100 } });
  });

  it("sells nothing where cards aren't taken, and gives nothing away", async () => {
    const without = client({ sales: undefined });
    expect((await without.getAccount()).data).toMatchObject({ packs: [], plans: [], top_up: null, by_card: null });
    for (const free of [client(), without]) {
      await expect(free.buyCredits(usd("10.00"), "r1")).rejects.toThrow("paid for by card");
      await expect(free.buyCreditPack("pack_1", "r1")).rejects.toThrow("paid for by card");
    }
    await expect(without.startPurchase({ amount: usd("10.00"), returnPath: "/", operationRef: "r1" })).rejects.toThrow("Nobody can pay by card");
  });

  it("opens a page for the caller's own account, adding what is left once the markup is kept", async () => {
    expect((await buy()).data.url).toBe("https://checkout.test/1");
    expect(start).toHaveBeenCalledWith({
      amount: usd("10.00"),
      returnUrl: "https://acme.test/studio/settings/plan",
      requestRef: "press-1",
      customer: { account_id: "person-1", adds: usd("7.692308"), label: "$10.00 to spend" },
    });
  });

  it.each([["https://evil.test/"], ["//evil.test/"], ["/\\evil.test"], ["studio"]])("never sends a payer on to %s", async (returnPath) => {
    await expect(buy({ returnPath })).rejects.toThrow("return_path");
    expect(start).not.toHaveBeenCalled();
  });

  it.each([["4.99"], ["1000.01"], ["-10"], ["x"]])("refuses %s", async (amount) => {
    await expect(buy({ amount: usd(amount) })).rejects.toThrow("Choose an amount");
  });

  it("takes no money for an account that couldn't be given credit", async () => {
    for (const standing of [null, { status: "revoked", body: {} }, { status: "paused", body: {} }]) {
      allowance = standing;
      await expect(buy()).rejects.toThrow("Nothing was charged");
    }
    expect(start).not.toHaveBeenCalled();
  });

  it("says so when there isn't enough behind the credits to sell them", async () => {
    start.mockRejectedValue(new CardPaymentsError(409, "not_covered"));
    await expect(buy()).rejects.toThrow("can't be added right now");
  });

  it("shows someone their own purchase, and nobody else's", async () => {
    const payment: CardPayment = { id: "cs_1", state: "added", amount: usd("10.00"), account_id: "person-1" };
    read.mockResolvedValue(payment);
    expect((await client().getPurchase("cs_1")).data).toEqual({ id: "cs_1", state: "added", amount: usd("10.00"), credits: 1000 });
    for (const account_id of ["person-2", null]) {
      read.mockResolvedValue({ ...payment, account_id });
      expect((await client().getPurchase("cs_1")).data).toBeNull();
    }
  });

  it("shows a balance in what was paid for it, not in what the network is paid", async () => {
    const { data } = await client({ generations: memoryGenerations(), describeProfile: async () => null }).getCreditBalance();
    expect(data).toEqual({ credits: 1040, allowance: { granted: "13", spent: "2.6", available: "10.4", currency: "USD" } });
  });
});

describe("buying credits by card on sample data", () => {
  it("adds them once, at the second look", async () => {
    const { mockProvider } = await import("./index");
    const client = createApiClient({ env: { MOCK_ONLY: "1" }, sales: mockProvider().cards, origin: async () => "http://localhost:3100" });
    const before = (await client.getCreditBalance()).data.credits;
    const { data: page } = await client.startPurchase({ amount: usd("10.00"), returnPath: "/settings/plan", operationRef: "sample-1" });
    expect(new URL(page.url).searchParams.get("card_payment")).toBe(page.id);
    expect((await client.getPurchase(page.id)).data?.state).toBe("adding");
    for (let look = 0; look < 3; look += 1) expect((await client.getPurchase(page.id)).data?.state).toBe("added");
    expect((await client.getCreditBalance()).data.credits).toBe(before + 1000);
  });
});
