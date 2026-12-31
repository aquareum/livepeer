import { preset } from "@livepeer/config";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const WEI = 10n ** 18n;
const ADDRESS = `0x${"ab".repeat(20)}`;
/** Arbitrum One, as each test has it, and the engine's one grant. */
const { chain, budgets, features } = vi.hoisted(() => ({
  features: { fund_grants: true },
  chain: { wallet: null as null | { balance: bigint; deposit: bigint; reserve: bigint; returns_at: string | null }, price: 2000 as number | null },
  budgets: { funded: 0.01, spent: 0, listGrants: vi.fn(), fundGrant: vi.fn() },
}));

vi.mock("server-only", () => ({}));
vi.mock("../instance", () => ({ instance: async () => ({ ...preset("full"), payments: { mode: "owner" } }) }));
vi.mock("./client", () => ({ paymentProvider: async () => ({ budgets, features }) }));
vi.mock("@livepeer/api-client", async (original) => ({
  ...(await original<typeof import("@livepeer/api-client")>()),
  readClearinghouseWallet: async () => chain.wallet ?? Promise.reject(new Error("Arbitrum One didn't answer")),
  readEthPrice: async () => chain.price ?? Promise.reject(new Error("Arbitrum One didn't answer")),
}));

import { eq, inArray, schema } from "@livepeer/db";

import { testDatabase, useTestDatabase } from "../data/testing";
import { backed, buyEth, canAddEth, canTakeBack, chooseFirstLimit, chooseTopUp, countArrival, forgetWallet, ownClearinghouse, payingWallet, readTakingBack, readTopUp, startPayments, takeEthBack, walletOrder } from "./clearinghouse";

const eth = (amount: number) => (BigInt(Math.round(amount * 10_000)) * WEI) / 10_000n;
const EMPTY = { balance: 0n, deposit: 0n, reserve: 0n, returns_at: null as string | null };

useTestDatabase();

/** What is kept of a top-up or of setup. */
const store = async (id: string) => (await testDatabase().select().from(schema.instanceSettings).where(eq(schema.instanceSettings.id, id)))[0]?.settings as Record<string, unknown> | undefined;

/** Looks as if for the first time in a while. */
const now = (wallet: Partial<typeof EMPTY> | null) => {
  chain.wallet = wallet && { ...EMPTY, ...wallet };
  forgetWallet();
  return ownClearinghouse();
};

beforeEach(async () => {
  vi.stubEnv("LIVEPEER_BUNDLE", "1");
  vi.stubEnv("MOCK_ONLY", "");
  vi.stubEnv("PAYER_ADDRESS", ADDRESS);
  chain.price = 2000;
  budgets.funded = 0.01;
  budgets.spent = 0;
  features.fund_grants = true;
  budgets.listGrants.mockReset().mockImplementation(async () => [{ id: "g", funded: { amount: String(budgets.funded), currency: "USD" }, spent: { amount: String(budgets.spent), currency: "USD" } }]);
  budgets.fundGrant.mockReset().mockImplementation(async (_id: string, { amount }: { amount: string }) => {
    budgets.funded += Number(amount);
    return { id: "g", funded: { amount: String(budgets.funded), currency: "USD" } };
  });
  await testDatabase().delete(schema.instanceSettings).where(inArray(schema.instanceSettings.id, ["clearinghouse", "eth_top_up", "eth_top_up_sample", "eth_back", "eth_back_sample", "wallet_program"]));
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
    expect(await chooseFirstLimit(50)).toEqual({ step: "eth", limit_usd: 50, address: ADDRESS, send_eth: "0.0755", send_usd: 151, reserve_usd: 100, arrived_eth: null, buy_usd: null });
    // The price moving doesn't change what was asked for, while someone is sending it.
    chain.price = 1000;
    expect((await now({})).setup).toMatchObject({ send_eth: "0.0755", send_usd: 76 });
  });

  it("asks for the rest when too little came, before it is set aside and after", async () => {
    await now({});
    await chooseFirstLimit(50);
    expect((await now({ balance: eth(0.02) })).setup).toMatchObject({ step: "eth", send_eth: "0.0555", arrived_eth: "0.0200" });
    expect((await now({ balance: eth(0.0005), deposit: eth(0.01), reserve: eth(0.05) })).setup).toMatchObject({ step: "eth", send_eth: "0.0150", reserve_usd: 0 });
  });

  it("waits for it to be set aside, then lets that much be spent, once, and says it is ready", async () => {
    await now({});
    await chooseFirstLimit(50);
    // An exchange took its fee from what was sent.
    expect(await now({ balance: eth(0.074) })).toMatchObject({ open: true, unpaid: true, setup: { step: "starting", send_eth: null } });
    expect(budgets.fundGrant).not.toHaveBeenCalled();
    const paid = { balance: eth(0.0004), deposit: eth(0.0235), reserve: eth(0.05) };
    chain.wallet = { ...EMPTY, ...paid };
    forgetWallet();
    const seen = await Promise.all([ownClearinghouse(), ownClearinghouse()]);
    for (const own of seen) expect(own).toMatchObject({ open: false, unpaid: false, address: ADDRESS, taking_back: null, setup: { step: "ready", limit_usd: 50 } });
    expect(budgets.fundGrant.mock.calls).toEqual([["g", { amount: "49.99", currency: "USD" }, "clearinghouse-setup-limit"]]);
    // It stays set up as the money is spent, and when Arbitrum One doesn't answer.
    expect((await now({ deposit: 1n, reserve: eth(0.05) })).unpaid).toBe(false);
    expect(await now(null)).toMatchObject({ unpaid: false, taking_back: null });
  });

  it.each([
    ["the ETH it was paid with", 0.01, 50, "0.0250"],
    ["no ETH where the engine already had some of the limit", 30, 50, null],
    ["no ETH where the least deposit is worth more than the limit", 0.01, 1, null],
  ])("writes down for its statement %s", async (_what, had, limit, paidWith) => {
    await testDatabase().delete(schema.fundingReadings);
    budgets.funded = had;
    await now({});
    await chooseFirstLimit(limit);
    expect((await now({ deposit: eth(0.025), reserve: eth(0.05) })).setup?.step).toBe("ready");
    expect(await testDatabase().select().from(schema.fundingReadings)).toMatchObject([{ grantId: "g", eth: paidWith }]);
  });

  it("isn't done until the engine has taken the limit, and tries again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await now({});
    await chooseFirstLimit(50);
    budgets.fundGrant.mockRejectedValueOnce(new Error("the engine is starting"));
    const paid = { deposit: eth(0.025), reserve: eth(0.05) };
    expect(await now(paid)).toMatchObject({ unpaid: true, setup: { step: "starting" } });
    expect((await now(paid)).setup?.step).toBe("ready");
  });

  it("isn't done while the limit can't be raised, or there is no grant to raise", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await now({});
    await chooseFirstLimit(50);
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
    await chooseFirstLimit(50);
    chain.wallet = { ...EMPTY, balance: eth(0.0755) };
    forgetWallet();
    expect((await ownClearinghouse(at)).setup?.step).toBe("starting");
    chain.wallet = { ...EMPTY, deposit: eth(0.025), reserve: eth(0.05) };
    await testDatabase().update(schema.instanceSettings).set({ settings: { limit_usd: 50, deposit_eth: "0.0250", done: true } }).where(eq(schema.instanceSettings.id, "clearinghouse"));
    expect((await ownClearinghouse(at + 5000)).taking_back).toBeNull();
  });

  it("can choose again until then, and not after", async () => {
    await now({});
    await chooseFirstLimit(50);
    expect(await chooseFirstLimit(100)).toMatchObject({ limit_usd: 100, send_eth: "0.1005" });
    await now({ deposit: eth(0.05), reserve: eth(0.05) });
    await expect(chooseFirstLimit(25)).rejects.toThrow("can't be set up from here");
  });

  it("refuses an amount that isn't one, and one it can't work out the ETH for", async () => {
    await now({});
    for (const amount of [0, -5, 1.5, Number.NaN, 1e9]) await expect(chooseFirstLimit(amount)).rejects.toThrow("whole number");
    chain.price = null;
    await now({});
    await expect(chooseFirstLimit(50)).rejects.toThrow("Arbitrum One didn't answer");
  });

  it("still says where the ETH goes while the wallet can't be read, and never an amount it doesn't know", async () => {
    await now({});
    await chooseFirstLimit(50);
    expect((await now(null)).setup).toMatchObject({ step: "eth", address: ADDRESS, send_eth: null });
  });
});

describe("where there is nothing to set up here", () => {
  it("sends an instance on sample data to the server, whose wallet isn't made yet", async () => {
    vi.stubEnv("MOCK_ONLY", "1");
    expect(await now({})).toMatchObject({ open: true, unpaid: true, sample: true, setup: null });
    await expect(chooseFirstLimit(50)).rejects.toThrow("can't be set up from here");
  });

  it("offers nothing outside the bundle, or without a wallet of its own", async () => {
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
    await chooseFirstLimit(50);
    const paid = { deposit: eth(0.025), reserve: eth(0.05) };
    await now(paid);
    const returns_at = "2026-12-28T12:00:00.000Z";
    expect((await now({ ...paid, returns_at })).taking_back).toEqual({ step: "waiting", eth: "0.0750", ready_at: returns_at });
    expect((await now({ balance: eth(0.075) })).taking_back).toEqual({ step: "back", eth: null, ready_at: null });
  });
});

describe("taking ETH back from the console", () => {
  const paid = { balance: eth(0.0005), deposit: eth(0.02), reserve: eth(0.06) };
  const returns_at = "2026-12-28T12:00:00.000Z";
  /** The network as it is now, with nothing kept from before. */
  const chainHas = (wallet: Partial<typeof EMPTY> | null) => {
    chain.wallet = wallet && { ...EMPTY, ...wallet };
    forgetWallet();
  };
  beforeEach(() => {
    vi.stubEnv("LIVEPEER_BUNDLE", "");
    vi.stubEnv("WALLET_SETS_ASIDE", "1");
    chainHas(paid);
    return () => vi.stubEnv("WALLET_SETS_ASIDE", "");
  });

  it("is offered only once the program that has the wallet has asked what to do, and while it goes on asking", async () => {
    const at = Date.now();
    expect(await canTakeBack(at)).toBe(false);
    await expect(takeEthBack(at)).rejects.toThrow("isn't answering");
    expect(await walletOrder(at)).toEqual({ payments: "on", reserve_share: 0 });
    expect(await canTakeBack(at)).toBe(true);
    expect(await canTakeBack(at + 6 * 60_000)).toBe(false);
    vi.stubEnv("WALLET_SETS_ASIDE", "");
    expect(await canTakeBack(at)).toBe(false);
  });

  it("goes from asked for to on its way to back, with nothing to spend once the network has been told", async () => {
    await walletOrder();
    expect(await takeEthBack()).toEqual({ step: "asked", eth: "0.0800", ready_at: null });
    expect(await walletOrder()).toEqual({ payments: "back", reserve_share: 0 });
    const standing = { left_usd: 40, funded_usd: 50, state: "active", risk: null, days_left: 12 } as const;
    // Until the network has been told, jobs may still be paid for, and nobody is told otherwise.
    expect(backed(standing, await ownClearinghouse())).toBe(standing);
    await expect(chooseTopUp(25)).rejects.toThrow("Start payments again first");
    chainHas({ ...paid, returns_at });
    expect(await readTakingBack()).toEqual({ step: "waiting", eth: "0.0800", ready_at: returns_at });
    expect(backed(standing, await ownClearinghouse())).toMatchObject({ left_usd: 0, state: "blocked" });
    chainHas({ balance: eth(0.0805) });
    expect(await readTakingBack()).toEqual({ step: "back", eth: "0.0805", ready_at: null });
    // However long the program has been quiet, what was asked for here can be called off here.
    expect(await canTakeBack(Date.now() + 86_400_000)).toBe(true);
  });

  it("still says jobs are stopped when the network can't be read", async () => {
    await walletOrder();
    await takeEthBack();
    chainHas(null);
    expect(await readTakingBack()).toEqual({ step: "asked", eth: null, ready_at: null });
  });

  it("starts again with as much of it in reserve as before, and says so until jobs can run", async () => {
    await walletOrder();
    await takeEthBack();
    chainHas({ balance: eth(0.0805) });
    const at = Date.now();
    expect(await startPayments(at)).toEqual({ step: "starting", eth: "0.0805", ready_at: null });
    expect(await walletOrder(at)).toEqual({ payments: "again", reserve_share: 750 });
    chainHas(paid);
    expect(await readTakingBack(at)).toBeNull();
    // What is done by hand long after isn't undone.
    expect(await walletOrder(at + 25 * 3_600_000)).toEqual({ payments: "on", reserve_share: 0 });
    chainHas({ ...paid, returns_at });
    expect(await readTakingBack(at + 25 * 3_600_000)).toMatchObject({ step: "waiting" });
  });

  it("asks for more ETH when it has all been moved on, enough to fill the reserve too", async () => {
    await walletOrder();
    await takeEthBack();
    chainHas({ balance: eth(0.0001) });
    expect(await startPayments()).toBeNull();
    expect(await walletOrder()).toEqual({ payments: "again", reserve_share: 0 });
    expect(await chooseTopUp(50)).toMatchObject({ send_eth: "0.0754", reserve_eth: "0.0500" });
    // Never less than can be set aside, however little it is.
    expect(await chooseTopUp(1)).toMatchObject({ send_eth: "0.0524" });
    // In the bundle too, however long after, while something sets it aside.
    vi.stubEnv("LIVEPEER_BUNDLE", "1");
    await walletOrder(Date.now() + 3_600_000);
    expect(await readTakingBack(Date.now() + 3_600_000)).toBeNull();
  });

  it("goes on telling the program to start again until a day after it has heard", async () => {
    const at = Date.now();
    await walletOrder(at);
    await takeEthBack(at);
    await startPayments(at);
    const later = at + 3 * 86_400_000;
    expect((await walletOrder(later))?.payments).toBe("again");
    expect((await walletOrder(later + 23 * 3_600_000))?.payments).toBe("again");
    expect((await walletOrder(later + 25 * 3_600_000))?.payments).toBe("on");
  });

  it("doesn't raise what jobs may spend for ETH that was there before", async () => {
    budgets.funded = 40;
    await look(paid);
    await walletOrder();
    await takeEthBack();
    await look({ balance: eth(0.0805) });
    await startPayments();
    budgets.fundGrant.mockClear();
    await look(paid);
    expect(budgets.fundGrant).not.toHaveBeenCalled();
  });

  it("can't be asked for when there is none, or when the network can't be read", async () => {
    await walletOrder();
    chainHas({});
    await expect(takeEthBack()).rejects.toThrow("nothing to take back");
    chainHas({ ...paid, balance: 0n });
    await expect(takeEthBack()).rejects.toThrow("no ETH left for the network's fee");
    chainHas(null);
    await expect(takeEthBack()).rejects.toThrow("Arbitrum One didn't answer");
    expect((await walletOrder())?.payments).toBe("on");
  });

  it("can be tried on sample data", async () => {
    vi.stubEnv("MOCK_ONLY", "1");
    const at = Date.now();
    expect(await takeEthBack(at)).toMatchObject({ step: "waiting", eth: "0.4900" });
    expect(await payingWallet(at)).toMatchObject({ usd: 0, largest_usd: 0 });
    expect(await readTakingBack(at + 3 * 86_400_000)).toMatchObject({ step: "back" });
    expect(await walletOrder(at)).toBeNull();
    vi.stubEnv("MOCK_ONLY", "");
    // Nothing tried there reaches a real wallet later.
    expect((await walletOrder(at))?.payments).toBe("on");
    vi.stubEnv("MOCK_ONLY", "1");
    expect(await startPayments(at)).toBeNull();
  });
});

/** Reads the wallet as if for the first time in a while. */
const look = async (wallet: Partial<typeof EMPTY> | null) => {
  chain.wallet = wallet && { ...EMPTY, ...wallet };
  forgetWallet();
  await countArrival();
  return payingWallet();
};

describe("what the wallet that pays has", () => {
  it("is said wherever its address is known, in the bundle or not", async () => {
    expect(await look({ deposit: eth(0.1), reserve: eth(0.05) })).toEqual({ usd: 200, eth: "0.1000", reserve_eth: "0.0500", reserve_usd: 100, largest_usd: 0.83 });
    vi.stubEnv("LIVEPEER_BUNDLE", "");
    expect(await look({ deposit: eth(0.02), reserve: eth(0.49) })).toEqual({ usd: 40, eth: "0.0200", reserve_eth: "0.4900", reserve_usd: 980, largest_usd: 8.1 });
  });

  it("isn't said without an address, an answer or a price, and is nothing once the ETH is asked for back", async () => {
    const paid = { deposit: eth(0.1), reserve: eth(0.05) };
    expect(await look(null)).toBeNull();
    expect(await look({ ...paid, returns_at: "2026-12-28T12:00:00.000Z" })).toMatchObject({ usd: 0, largest_usd: 0 });
    chain.price = null;
    expect(await look(paid)).toBeNull();
    chain.price = 2000;
    vi.stubEnv("PAYER_ADDRESS", "");
    expect(await look(paid)).toBeNull();
  });
});

describe("ETH that comes with nobody adding it here", () => {
  const paid = { deposit: eth(0.013), reserve: eth(0.05) };
  const raises = () => budgets.fundGrant.mock.calls.map(([, { amount }]) => amount);
  beforeEach(() => {
    vi.stubEnv("LIVEPEER_BUNDLE", "");
    budgets.funded = 30;
    budgets.spent = 10;
  });

  it("may all be spent the first time the wallet is looked at, then only what comes after, once", async () => {
    await look(paid);
    expect(raises()).toEqual(["6.00"]);
    await look(paid);
    expect(raises()).toEqual(["6.00"]);
    await look({ ...paid, deposit: eth(0.0155) });
    await look({ ...paid, deposit: eth(0.0155) });
    expect(raises()).toEqual(["6.00", "5.00"]);
    // Nobody chose an amount, so nobody is told where theirs has got to.
    expect(await readTopUp()).toBeNull();
  });

  it("is written down with the day and how much ETH it was, except what was there already", async () => {
    await testDatabase().delete(schema.fundingReadings);
    await look(paid);
    await look({ ...paid, deposit: eth(0.0155) });
    expect((await testDatabase().select().from(schema.fundingReadings)).map(({ fundedUsd, eth: sent }) => [Number(fundedUsd), sent]).sort()).toEqual([[36, null], [41, "0.0025"]]);
  });

  it("isn't mistaken for the price of ETH going up, or for jobs costing the wallet less than they were counted at", async () => {
    await look(paid);
    chain.price = 3000;
    await look(paid);
    budgets.spent = 14;
    await look({ ...paid, deposit: eth(0.012) });
    expect(raises()).toEqual(["6.00"]);
  });

  it("may be spent once the limit runs out before the wallet does", async () => {
    await look(paid);
    budgets.spent = 35.5;
    await look({ ...paid, deposit: eth(0.002) });
    expect(raises()).toEqual(["6.00", "3.50"]);
  });

  it("is counted beside what someone is waiting for, who goes on waiting", async () => {
    vi.stubEnv("WALLET_SETS_ASIDE", "1");
    budgets.fundGrant.mockRejectedValueOnce(new Error("the engine is starting"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await look(paid);
    await expect(chooseTopUp(25)).resolves.toMatchObject({ step: "waiting" });
    expect(raises()).toEqual(["6.00", "6.00"]);
    await look(paid);
    expect((await readTopUp())?.step).toBe("waiting");
    await look({ ...paid, deposit: eth(0.0155) });
    expect((await readTopUp())?.step).toBe("done");
    expect(raises()).toEqual(["6.00", "6.00", "5.00"]);
    vi.stubEnv("WALLET_SETS_ASIDE", "");
  });

  it("is counted for someone whose amount was chosen before it was, without ending their wait", async () => {
    const settings = { usd: 25, send_eth: "0.0125", balance_wei: "0", deposit_wei: String(paid.deposit), reserve_wei: String(paid.reserve), ref: "old", raise_usd: null, reserved: false, done_at: null };
    await testDatabase().insert(schema.instanceSettings).values({ id: "eth_top_up", settings, updatedAt: new Date() });
    await look(paid);
    expect(raises()).toEqual(["6.00"]);
    expect((await readTopUp())?.step).toBe("waiting");
  });

  it("isn't counted twice when it was already counted by an earlier version", async () => {
    budgets.funded = 36;
    const settings = { usd: 25, send_eth: "0.0125", balance_wei: "0", deposit_wei: "0", reserve_wei: String(paid.reserve), ref: "old", raise_usd: "26.00", reserved: false, done_at: 1 };
    await testDatabase().insert(schema.instanceSettings).values({ id: "eth_top_up", settings, updatedAt: new Date() });
    await look(paid);
    expect(raises()).toEqual([]);
  });

  it("changes nothing while the first amount is being set up, while ETH is on its way back, or where the limit can't be raised", async () => {
    vi.stubEnv("LIVEPEER_BUNDLE", "1");
    await look(paid);
    vi.stubEnv("LIVEPEER_BUNDLE", "");
    await look({ ...paid, returns_at: "2026-12-28T12:00:00.000Z" });
    features.fund_grants = false;
    await look(paid);
    expect(raises()).toEqual([]);
  });
});

describe("adding ETH", () => {
  const before = { balance: eth(0.008), deposit: eth(0.01), reserve: eth(0.05) };
  beforeEach(() => {
    budgets.funded = 20;
  });

  it("is offered only where something sets it aside", async () => {
    expect(canAddEth()).toBe(true);
    vi.stubEnv("LIVEPEER_BUNDLE", "");
    expect(canAddEth()).toBe(false);
    await expect(chooseTopUp(25)).rejects.toThrow("can't be added from here");
    vi.stubEnv("WALLET_SETS_ASIDE", "1");
    expect(canAddEth()).toBe(true);
    vi.stubEnv("WALLET_SETS_ASIDE", "");
  });

  it("lets jobs spend what arrives, once", async () => {
    await look(before);
    expect(await chooseTopUp(25)).toEqual({ usd: 25, send_eth: "0.0125", reserve_eth: null, address: ADDRESS, step: "waiting", buy_usd: null });
    expect((await readTopUp())?.step).toBe("waiting");
    await look({ ...before, balance: eth(0.0205) });
    expect((await readTopUp())?.step).toBe("arriving");
    expect(budgets.fundGrant).not.toHaveBeenCalled();
    chain.wallet = { ...EMPTY, ...before, deposit: eth(0.0225) };
    forgetWallet();
    // Seeing what the wallet has, as anyone on the team may, never changes what jobs may spend.
    expect(await payingWallet()).toMatchObject({ usd: 45 });
    expect(budgets.fundGrant).not.toHaveBeenCalled();
    await Promise.all([countArrival(), countArrival()]);
    expect((await readTopUp())?.step).toBe("done");
    expect(budgets.fundGrant.mock.calls).toEqual([["g", { amount: "25.00", currency: "USD" }, expect.stringMatching(/^eth-top-up-/)]]);
  });

  it("counts what arrives in full when jobs were paid for while it was on its way", async () => {
    await look(before);
    await chooseTopUp(25);
    await look({ ...before, deposit: eth(0.002) });
    expect((await readTopUp())?.step).toBe("waiting");
    budgets.spent = 16;
    await look({ ...before, deposit: eth(0.0095) });
    expect((await readTopUp())?.step).toBe("done");
    expect(budgets.fundGrant.mock.calls[0]?.[1]).toEqual({ amount: "15.00", currency: "USD" });
  });

  it("says so when all of it went into a reserve that was short, and lets jobs spend none of it", async () => {
    const short = { ...before, reserve: eth(0.03) };
    await look(short);
    await chooseTopUp(25);
    await look({ ...short, reserve: eth(0.0425) });
    expect((await readTopUp())?.step).toBe("reserve");
    expect(budgets.fundGrant).not.toHaveBeenCalled();
  });

  it("keeps an amount chosen while the one before was still being counted", async () => {
    await look(before);
    await chooseTopUp(25);
    const next = { ...(await store("eth_top_up")), usd: 100, ref: "newer", raise_usd: null };
    budgets.fundGrant.mockImplementationOnce(async () => {
      await testDatabase().update(schema.instanceSettings).set({ settings: next }).where(eq(schema.instanceSettings.id, "eth_top_up"));
    });
    await look({ ...before, deposit: eth(0.0225) });
    expect(await store("eth_top_up")).toEqual(next);
  });

  it("never lets jobs spend more than the wallet has", async () => {
    budgets.funded = 40;
    await testDatabase().delete(schema.fundingReadings);
    await look(before);
    await chooseTopUp(25);
    await look({ ...before, deposit: eth(0.0225) });
    // A statement doesn't say that $5 was paid with all the ETH that came.
    expect((await testDatabase().select().from(schema.fundingReadings)).map(({ fundedUsd, eth: sent }) => [Number(fundedUsd), sent])).toEqual([[45, null]]);
    expect(budgets.fundGrant.mock.calls[0]?.[1]).toEqual({ amount: "5.00", currency: "USD" });
  });

  it("asks the engine for the same amount under the same name when it has to try again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await look(before);
    await chooseTopUp(25);
    budgets.fundGrant.mockRejectedValueOnce(new Error("the engine is starting"));
    await look({ ...before, deposit: eth(0.0225) });
    expect((await store("eth_top_up"))?.done_at).toBeNull();
    chain.price = 3000;
    await expect(chooseTopUp(50)).resolves.toMatchObject({ usd: 50 });
    const [first, second] = budgets.fundGrant.mock.calls;
    expect(second).toEqual(first);
  });

  it("refuses an amount that isn't one, and one it can't work out the ETH for", async () => {
    await look(before);
    for (const amount of [0, -5, 1.5, Number.NaN, 1e9]) await expect(chooseTopUp(amount)).rejects.toThrow("whole number");
    await look(null);
    await expect(chooseTopUp(25)).rejects.toThrow("Arbitrum One didn't answer");
  });

  it("never gives an address on sample data", async () => {
    vi.stubEnv("MOCK_ONLY", "1");
    expect(await chooseTopUp(50)).toEqual({ usd: 50, send_eth: "0.0250", reserve_eth: null, address: null, step: "waiting", buy_usd: 50 });
  });

  it("can be bought on sample data: nothing comes until it is paid for, and it is added once", async () => {
    vi.stubEnv("MOCK_ONLY", "1");
    const checks = { email: "sample-email", phone: "sample-phone" };
    await chooseTopUp(50);
    await expect(buyEth(25, checks)).rejects.toThrow("isn't being added any more");
    expect((await readTopUp())?.step).toBe("waiting");
    const paid = Date.now();
    await buyEth(50, checks, paid);
    expect((await readTopUp(paid + 1000))?.step).toBe("arriving");
    expect(budgets.fundGrant).not.toHaveBeenCalled();
    await expect(buyEth(50, checks)).rejects.toThrow("isn't being added any more");
    expect((await readTopUp(paid + 4000))?.step).toBe("done");
    await readTopUp(paid + 6000);
    expect(new Set(budgets.fundGrant.mock.calls.map((call) => JSON.stringify(call))).size).toBe(1);
  });

  it("isn't sold anywhere else yet, and never for less or more than can be bought", async () => {
    await look(before);
    expect((await chooseTopUp(25)).buy_usd).toBeNull();
    await expect(buyEth(25, { email: "a", phone: "b" })).rejects.toThrow("can't be bought");
    vi.stubEnv("MOCK_ONLY", "1");
    expect((await chooseTopUp(1)).buy_usd).toBe(5);
    expect((await chooseTopUp(1000)).buy_usd).toBeNull();
    await expect(buyEth(1000, { email: "a", phone: "b" })).rejects.toThrow("can't be bought");
  });
});

describe("what there is to spend", () => {
  const standing = { left_usd: 40, funded_usd: 50, state: "active", risk: null, days_left: 12 } as const;

  it("is nothing before a wallet pays, and what the engine says once one does", () => {
    expect(backed(standing, { unpaid: true, taking_back: null })).toMatchObject({ left_usd: 0, funded_usd: 0 });
    expect(backed(standing, { unpaid: false, taking_back: null })).toBe(standing);
  });

  it("is nothing once the ETH behind it is asked for back, whatever the limit", () => {
    const taking_back = { step: "waiting" as const, eth: "0.1516", ready_at: "2026-12-28T18:00:00.000Z" };
    expect(backed(standing, { unpaid: false, taking_back })).toEqual({ left_usd: 0, funded_usd: 50, state: "blocked", risk: null, days_left: null });
  });
});
