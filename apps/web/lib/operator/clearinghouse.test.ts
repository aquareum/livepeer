import { preset } from "@livepeer/config";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const WEI = 10n ** 18n;
const ADDRESS = `0x${"ab".repeat(20)}`;
/** Arbitrum One, as each test has it, and the engine's one grant. */
const { chain, budgets, features } = vi.hoisted(() => ({
  features: { fund_grants: true },
  chain: { wallet: null as null | { balance: bigint; deposit: bigint; reserve: bigint; returns_at: string | null }, price: 2000 as number | null },
  budgets: { funded: 0.01, listGrants: vi.fn(), fundGrant: vi.fn() },
}));

vi.mock("server-only", () => ({}));
vi.mock("./client", () => ({ paymentProvider: async () => ({ budgets, features }) }));
vi.mock("@livepeer/api-client", async (original) => ({
  ...(await original<typeof import("@livepeer/api-client")>()),
  readClearinghouseWallet: async () => chain.wallet ?? Promise.reject(new Error("Arbitrum One didn't answer")),
  readEthPrice: async () => chain.price ?? Promise.reject(new Error("Arbitrum One didn't answer")),
}));

import { eq, schema } from "@livepeer/db";

import { testDatabase, useTestDatabase } from "../data/testing";
import { backed, chooseFirstLimit, forgetWallet, largestJob, ownClearinghouse } from "./clearinghouse";

const config = { ...preset("full"), payments: { mode: "owner" as const } };
const eth = (amount: number) => (BigInt(Math.round(amount * 10_000)) * WEI) / 10_000n;
const EMPTY = { balance: 0n, deposit: 0n, reserve: 0n, returns_at: null as string | null };

useTestDatabase();

/** Looks as if for the first time in a while. */
const now = (wallet: Partial<typeof EMPTY> | null) => {
  chain.wallet = wallet && { ...EMPTY, ...wallet };
  forgetWallet();
  return ownClearinghouse(config);
};

beforeEach(async () => {
  vi.stubEnv("LIVEPEER_BUNDLE", "1");
  vi.stubEnv("MOCK_ONLY", "");
  vi.stubEnv("PAYER_ADDRESS", ADDRESS);
  chain.price = 2000;
  budgets.funded = 0.01;
  features.fund_grants = true;
  budgets.listGrants.mockReset().mockImplementation(async () => [{ id: "g", funded: { amount: String(budgets.funded), currency: "USD" } }]);
  budgets.fundGrant.mockReset().mockImplementation(async (_id: string, { amount }: { amount: string }) => {
    budgets.funded += Number(amount);
  });
  await testDatabase().delete(schema.instanceSettings).where(eq(schema.instanceSettings.id, "clearinghouse"));
});
afterAll(() => {
  vi.unstubAllEnvs();
});

describe("setting up payments", () => {
  it("asks for an amount first, and nothing pays for jobs until it is there", async () => {
    expect(await now({})).toEqual({ open: true, unpaid: true, sample: false, setup: null, address: null, taking_back: null });
  });

  it("says what to send for the amount: that, the reserve and the network's fees", async () => {
    await now({});
    expect(await chooseFirstLimit(config, 50)).toEqual({ step: "eth", limit_usd: 50, address: ADDRESS, send_eth: "0.0755", send_usd: 151, reserve_usd: 100, arrived_eth: null });
    // The price moving doesn't change what was asked for, while someone is sending it.
    chain.price = 1000;
    expect((await now({})).setup).toMatchObject({ send_eth: "0.0755", send_usd: 76 });
  });

  it("asks for the rest when too little came, before it is set aside and after", async () => {
    await now({});
    await chooseFirstLimit(config, 50);
    expect((await now({ balance: eth(0.02) })).setup).toMatchObject({ step: "eth", send_eth: "0.0555", arrived_eth: "0.0200" });
    expect((await now({ balance: eth(0.0005), deposit: eth(0.01), reserve: eth(0.05) })).setup).toMatchObject({ step: "eth", send_eth: "0.0150", reserve_usd: 0 });
  });

  it("waits for it to be set aside, then lets that much be spent, once, and says it is ready", async () => {
    await now({});
    await chooseFirstLimit(config, 50);
    // An exchange took its fee from what was sent.
    expect(await now({ balance: eth(0.074) })).toMatchObject({ open: true, unpaid: true, setup: { step: "starting", send_eth: null } });
    expect(budgets.fundGrant).not.toHaveBeenCalled();
    const paid = { balance: eth(0.0004), deposit: eth(0.0235), reserve: eth(0.05) };
    chain.wallet = { ...EMPTY, ...paid };
    forgetWallet();
    const seen = await Promise.all([ownClearinghouse(config), ownClearinghouse(config)]);
    for (const own of seen) expect(own).toMatchObject({ open: false, unpaid: false, address: ADDRESS, taking_back: null, setup: { step: "ready", limit_usd: 50 } });
    expect(budgets.fundGrant.mock.calls).toEqual([["g", { amount: "49.99", currency: "USD" }, "clearinghouse-setup-limit"]]);
    // It stays set up as the money is spent, and when Arbitrum One doesn't answer.
    expect((await now({ deposit: 1n, reserve: eth(0.05) })).unpaid).toBe(false);
    expect(await now(null)).toMatchObject({ unpaid: false, taking_back: null });
  });

  it("isn't done until the engine has taken the limit, and tries again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await now({});
    await chooseFirstLimit(config, 50);
    budgets.fundGrant.mockRejectedValueOnce(new Error("the engine is starting"));
    const paid = { deposit: eth(0.025), reserve: eth(0.05) };
    expect(await now(paid)).toMatchObject({ unpaid: true, setup: { step: "starting" } });
    expect((await now(paid)).setup?.step).toBe("ready");
  });

  it("isn't done while the limit can't be raised, or there is no grant to raise", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await now({});
    await chooseFirstLimit(config, 50);
    const paid = { deposit: eth(0.025), reserve: eth(0.05) };
    budgets.listGrants.mockResolvedValueOnce([]);
    expect((await now(paid)).setup?.step).toBe("starting");
    features.fund_grants = false;
    expect((await now(paid)).setup?.step).toBe("starting");
    features.fund_grants = true;
    expect((await now(paid)).setup?.step).toBe("ready");
  });

  it("carries on from what the first version kept", async () => {
    const keep = async (step: string) => {
      const settings = { setup: { step, limit_usd: 50 }, taking_back: null, heard: 1 };
      await testDatabase().insert(schema.instanceSettings).values({ id: "clearinghouse", settings, updatedAt: new Date() }).onConflictDoUpdate({ target: schema.instanceSettings.id, set: { settings } });
    };
    await keep("eth");
    expect(await now({})).toMatchObject({ open: true, setup: null });
    await keep("ready");
    expect(await now({ deposit: eth(0.025), reserve: eth(0.05) })).toMatchObject({ open: false, unpaid: false, address: ADDRESS, setup: { step: "ready", limit_usd: 50 } });
  });

  it("doesn't go on saying the wallet is empty when another part of the app has found that it isn't", async () => {
    const at = Date.now();
    await now({});
    await chooseFirstLimit(config, 50);
    chain.wallet = { ...EMPTY, balance: eth(0.0755) };
    forgetWallet();
    expect((await ownClearinghouse(config, at)).setup?.step).toBe("starting");
    chain.wallet = { ...EMPTY, deposit: eth(0.025), reserve: eth(0.05) };
    await testDatabase().update(schema.instanceSettings).set({ settings: { limit_usd: 50, deposit_eth: "0.0250", done: true } }).where(eq(schema.instanceSettings.id, "clearinghouse"));
    expect((await ownClearinghouse(config, at + 5000)).taking_back).toBeNull();
  });

  it("can choose again until then, and not after", async () => {
    await now({});
    await chooseFirstLimit(config, 50);
    expect(await chooseFirstLimit(config, 100)).toMatchObject({ limit_usd: 100, send_eth: "0.1005" });
    await now({ deposit: eth(0.05), reserve: eth(0.05) });
    await expect(chooseFirstLimit(config, 25)).rejects.toThrow("can't be set up from here");
  });

  it("refuses an amount that isn't one, and one it can't work out the ETH for", async () => {
    await now({});
    for (const amount of [0, -5, 1.5, Number.NaN, 1e9]) await expect(chooseFirstLimit(config, amount)).rejects.toThrow("whole number");
    chain.price = null;
    await now({});
    await expect(chooseFirstLimit(config, 50)).rejects.toThrow("Arbitrum One didn't answer");
  });

  it("still says where the ETH goes while the wallet can't be read, and never an amount it doesn't know", async () => {
    await now({});
    await chooseFirstLimit(config, 50);
    expect((await now(null)).setup).toMatchObject({ step: "eth", address: ADDRESS, send_eth: null });
  });
});

describe("where there is nothing to set up here", () => {
  it("sends an instance on sample data to the server, whose wallet isn't made yet", async () => {
    vi.stubEnv("MOCK_ONLY", "1");
    expect(await now({})).toMatchObject({ open: true, unpaid: true, sample: true, setup: null });
    await expect(chooseFirstLimit(config, 50)).rejects.toThrow("can't be set up from here");
  });

  it("offers nothing outside the bundle, without a wallet of its own, or to an instance that sells", async () => {
    expect((await ownClearinghouse({ ...config, payments: { mode: "merchant" } })).open).toBe(false);
    vi.stubEnv("PAYER_ADDRESS", "");
    expect(await now({})).toMatchObject({ open: false, unpaid: false });
    vi.stubEnv("PAYER_ADDRESS", ADDRESS);
    vi.stubEnv("LIVEPEER_BUNDLE", "");
    expect((await now({})).open).toBe(false);
  });
});

describe("taking ETH back", () => {
  it("is read from the network: on its way, then gone", async () => {
    await now({});
    await chooseFirstLimit(config, 50);
    const paid = { deposit: eth(0.025), reserve: eth(0.05) };
    await now(paid);
    const returns_at = "2026-12-28T12:00:00.000Z";
    expect((await now({ ...paid, returns_at })).taking_back).toEqual({ eth: "0.0750", ready_at: returns_at });
    expect((await now({ balance: eth(0.075) })).taking_back).toEqual({ eth: null, ready_at: null });
  });
});

describe("the most expensive job the wallet can pay for", () => {
  const largest = (wallet: Partial<typeof EMPTY> | null) => {
    chain.wallet = wallet && { ...EMPTY, ...wallet };
    forgetWallet();
    return largestJob();
  };

  it("is said wherever the wallet's address is known, in the bundle or not", async () => {
    expect(await largest({ deposit: eth(0.1), reserve: eth(0.05) })).toBe(0.83);
    vi.stubEnv("LIVEPEER_BUNDLE", "");
    expect(await largest({ deposit: eth(0.1), reserve: eth(0.49) })).toBe(8.1);
  });

  it("isn't said without an address, an answer or a price, or once the ETH is asked for back", async () => {
    const paid = { deposit: eth(0.1), reserve: eth(0.05) };
    expect(await largest(null)).toBeNull();
    expect(await largest({ ...paid, returns_at: "2026-12-28T12:00:00.000Z" })).toBeNull();
    chain.price = null;
    expect(await largest(paid)).toBeNull();
    chain.price = 2000;
    vi.stubEnv("PAYER_ADDRESS", "");
    expect(await largest(paid)).toBeNull();
  });
});

describe("what there is to spend", () => {
  const standing = { left_usd: 40, funded_usd: 50, state: "active", risk: null, days_left: 12 } as const;

  it("is nothing before a wallet pays, and what the engine says once one does", () => {
    expect(backed(standing, { unpaid: true, taking_back: null })).toMatchObject({ left_usd: 0, funded_usd: 0 });
    expect(backed(standing, { unpaid: false, taking_back: null })).toBe(standing);
  });

  it("is nothing once the ETH behind it is asked for back, whatever the limit", () => {
    const taking_back = { eth: "0.1516", ready_at: "2026-12-28T18:00:00.000Z" };
    expect(backed(standing, { unpaid: false, taking_back })).toEqual({ left_usd: 0, funded_usd: 50, state: "blocked", risk: null, days_left: null });
  });
});
