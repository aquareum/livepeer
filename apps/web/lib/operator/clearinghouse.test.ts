import { createHmac } from "node:crypto";

import { preset } from "@livepeer/config";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { eq, schema } from "@livepeer/db";

import { testDatabase, useTestDatabase } from "../data/testing";
import { backed, ownClearinghouse, takeReport } from "./clearinghouse";

const SECRET = "a-secret-of-more-than-thirty-two-characters";
const NOW = Date.UTC(2026, 11, 26, 12);
const ADDRESS = `0x${"ab".repeat(20)}`;
const setup = { step: "eth", limit_usd: 50, wallet: "new", address: ADDRESS, send_eth: "0.1521", send_usd: 241, reserve_usd: 190, arrived_eth: null, problem: null };
const config = { ...preset("full"), payments: { mode: "owner" as const } };

useTestDatabase();

beforeEach(async () => {
  vi.stubEnv("SESSION_SECRET", SECRET);
  vi.stubEnv("LIVEPEER_BUNDLE", "1");
  vi.stubEnv("MOCK_ONLY", "1");
  await testDatabase().delete(schema.instanceSettings).where(eq(schema.instanceSettings.id, "clearinghouse"));
});
afterAll(() => {
  vi.unstubAllEnvs();
});

/** Sends what the command would, signed as it signs it. */
function send(about: unknown, { at = NOW, secret = SECRET, body = JSON.stringify(about), signedBody = body }: { at?: number; secret?: string; body?: string; signedBody?: string } = {}) {
  const seconds = String(Math.floor(at / 1000));
  const signature = createHmac("sha256", secret).update(`clearinghouse-setup.v1:${seconds}.${signedBody}`).digest("base64url");
  return takeReport(new Headers({ "x-livepeer-at": seconds, "x-livepeer-signature": signature }), body, NOW);
}

describe("what the setup command says", () => {
  it("is kept and shown when it is signed with the instance's secret", async () => {
    expect(await ownClearinghouse(config, NOW)).toEqual({ open: true, unpaid: true, setup: null, address: null, taking_back: null });
    expect(await send({ setup })).toBe(true);
    expect(await ownClearinghouse(config, NOW)).toEqual({ open: true, unpaid: true, setup, address: null, taking_back: null });
  });

  it("is refused with another secret, changed on the way, old, or out of order", async () => {
    expect(await send({ setup }, { secret: "another-secret-of-more-than-thirty-two-chars" })).toBe(false);
    expect(await send({ setup }, { signedBody: JSON.stringify({ setup: { ...setup, address: `0x${"cd".repeat(20)}` } }) })).toBe(false);
    expect(await send({ setup }, { at: NOW - 301_000 })).toBe(false);
    expect(await takeReport(new Headers(), JSON.stringify({ setup }), NOW)).toBe(false);
    expect(await send({ setup })).toBe(true);
    expect(await send({ setup: { ...setup, step: "preparing" } }, { at: NOW - 10_000 })).toBe(false);
    expect((await ownClearinghouse(config, NOW)).setup?.step).toBe("eth");
  });

  it("is refused outside the bundle, and where the secret is only the stand-in for sample data", async () => {
    vi.stubEnv("SESSION_SECRET", "");
    expect(await send({ setup }, { secret: "development-only-session-secret-not-for-production" })).toBe(false);
    vi.stubEnv("SESSION_SECRET", SECRET);
    vi.stubEnv("LIVEPEER_BUNDLE", "");
    expect(await send({ setup })).toBe(false);
    expect((await ownClearinghouse(config, NOW)).open).toBe(false);
  });

  it("is refused when it isn't shaped like a report", async () => {
    for (const about of [null, [], {}, { setup: null }, { setup: { ...setup, step: "done" } }, { setup: { ...setup, address: "0x12" } }, { setup: { ...setup, send_eth: "<b>1</b>" } }, { setup: { ...setup, problem: "quiet" } }, { taking_back: { eth: "1", ready_at: "soon", done: false } }]) {
      expect(await send(about)).toBe(false);
    }
    expect(await send(null, { body: "{" })).toBe(false);
  });

  it("keeps only the fields it knows", async () => {
    await send({ setup: { ...setup, password: "x" } });
    expect((await ownClearinghouse(config, NOW)).setup).toEqual(setup);
  });
});

describe("what the console shows", () => {
  it("says so when the command has gone quiet, later while the app restarts", async () => {
    await send({ setup });
    expect((await ownClearinghouse(config, NOW + 59_000)).setup?.problem).toBeNull();
    expect((await ownClearinghouse(config, NOW + 62_000)).setup?.problem).toBe("quiet");
    await send({ setup: { ...setup, step: "starting" } });
    expect((await ownClearinghouse(config, NOW + 62_000)).setup?.problem).toBeNull();
    expect((await ownClearinghouse(config, NOW + 300_000)).setup?.problem).toBe("quiet");
  });

  it("follows setup onto the network, then has the wallet and what is being taken back", async () => {
    vi.stubEnv("MOCK_ONLY", "");
    expect((await ownClearinghouse(config, NOW)).open).toBe(false);
    await send({ setup: { ...setup, step: "starting" } });
    expect((await ownClearinghouse(config, NOW)).open).toBe(true);
    await send({ setup: { ...setup, step: "ready" } });
    expect(await ownClearinghouse(config, NOW)).toMatchObject({ open: false, address: ADDRESS, taking_back: null });
    const taking_back = { eth: "0.1432", ready_at: "2026-12-28T12:00:00.000Z", done: false };
    expect(await send({ taking_back })).toBe(true);
    expect((await ownClearinghouse(config, NOW)).taking_back).toEqual(taking_back);
    expect(await send({ taking_back: null })).toBe(true);
    expect((await ownClearinghouse(config, NOW)).taking_back).toBeNull();
  });

  it("offers nothing to an instance that sells", async () => {
    expect((await ownClearinghouse({ ...config, payments: { mode: "merchant" } }, NOW)).open).toBe(false);
  });
});

describe("what there is to spend", () => {
  const standing = { left_usd: 40, funded_usd: 50, state: "active", risk: null, days_left: 12 } as const;

  it("is nothing before a wallet pays, and what the engine says once one does", () => {
    expect(backed(standing, { unpaid: true, taking_back: null })).toMatchObject({ left_usd: 0, funded_usd: 0 });
    expect(backed(standing, { unpaid: false, taking_back: null })).toBe(standing);
  });

  it("is nothing once the ETH behind it is asked for back, whatever the limit", () => {
    const taking_back = { eth: "0.1516", ready_at: "2026-12-28T18:00:00.000Z", done: false };
    expect(backed(standing, { unpaid: false, taking_back })).toEqual({ left_usd: 0, funded_usd: 50, state: "blocked", risk: null, days_left: null });
  });
});
