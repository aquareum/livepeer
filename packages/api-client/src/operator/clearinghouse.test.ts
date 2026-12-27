import { afterEach, describe, expect, it, vi } from "vitest";

import { largestJobUsd, readClearinghouseFunds, readClearinghouseWallet, readEthPrice } from "./clearinghouse";

const word = (value: bigint) => value.toString(16).padStart(64, "0");
const answer = (...values: bigint[]) => ({ jsonrpc: "2.0", id: 1, result: `0x${values.map(word).join("")}` });

afterEach(() => vi.unstubAllGlobals());

describe("a self-hosted clearinghouse's wallet", () => {
  it("is read by its public address alone, in ETH and dollars", async () => {
    const asked: Array<{ to: string; data: string }> = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      const { method, params } = JSON.parse(String(init.body)) as { method: string; params: [{ to: string; data: string }] };
      if (method === "eth_getBalance") return Response.json({ result: "0x0" });
      asked.push(params[0]);
      return Response.json(params[0].data === "0x50d25bcd" ? answer(158_300_000_000n) : answer(23_200_000_000_000_000n, 0n, 120_000_000_000_000_000n, 0n));
    }));
    expect(await readClearinghouseFunds(`0x${"AB".repeat(20)}`)).toEqual({ deposit: { eth: "0.0232", usd: 37 }, reserve: { eth: "0.1200", usd: 190 } });
    expect(asked.find(({ data }) => data.startsWith("0xe1a589da"))?.data).toBe(`0xe1a589da${"0".repeat(24)}${"ab".repeat(20)}`);
  });

  it("is an error, and never a figure, when Arbitrum One answers with something else", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: { code: 429 } })));
    await expect(readEthPrice()).rejects.toThrow();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(answer(0n))));
    await expect(readEthPrice()).rejects.toThrow();
    await expect(readClearinghouseFunds("0x12")).rejects.toThrow("not a wallet address");
  });
});

describe("the most expensive job a wallet can pay for", () => {
  const eth = (amount: number) => BigInt(amount * 10_000) * 10n ** 14n;

  it("follows from its reserve, rounded down", () => {
    expect(largestJobUsd(eth(0.05), 1600)).toBe(0.66);
    expect(largestJobUsd(eth(0.49), 1600)).toBe(6.5);
    expect(largestJobUsd(eth(1), 1600)).toBe(13);
    expect(largestJobUsd(0n, 1600)).toBe(0);
  });

  it("is never more than the signer pays for one job", () => {
    expect(largestJobUsd(eth(50), 1600)).toBe(16);
    expect(largestJobUsd(eth(50), 4000)).toBe(20);
  });
});

describe("what a wallet has", () => {
  const ADDRESS = `0x${"ab".repeat(20)}`;
  const NOW = Date.UTC(2026, 11, 26, 12);
  /** Arbitrum One, for a wallet with ETH set aside and, when it was asked for back, the round that frees it. */
  const network = (withdrawRound: bigint) =>
    vi.fn(async (_url: string, init: RequestInit) => {
      const { method, params } = JSON.parse(String(init.body)) as { method: string; params: [{ data: string }] };
      if (method === "eth_getBalance") return Response.json({ result: "0x1f4" });
      return Response.json(params[0].data === "0x8a19c8bc" ? answer(4453n) : answer(7n, withdrawRound, 5n, 0n));
    });

  it("is what is in it and what it set aside, through the RPC it is given", async () => {
    const fetched = network(0n);
    vi.stubGlobal("fetch", fetched);
    expect(await readClearinghouseWallet(ADDRESS, { rpc: "https://rpc.example/key" })).toEqual({ balance: 500n, deposit: 7n, reserve: 5n, returns_at: null });
    expect(new Set(fetched.mock.calls.map(([url]) => url))).toEqual(new Set(["https://rpc.example/key"]));
  });

  it("isn't on its way back once it has all been taken, though the network keeps the round", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_url: string, { body }: { body: string }) => Response.json({ result: JSON.parse(body).method === "eth_getBalance" ? "0x1f4" : `0x${[0n, 4400n, 0n, 0n].map((value) => value.toString(16).padStart(64, "0")).join("")}` })));
    expect(await readClearinghouseWallet(ADDRESS, {}, NOW)).toEqual({ balance: 500n, deposit: 0n, reserve: 0n, returns_at: null });
  });

  it("says when ETH that was asked for back is let go of, and never a time that has passed", async () => {
    vi.stubGlobal("fetch", network(4455n));
    expect((await readClearinghouseWallet(ADDRESS, {}, NOW)).returns_at).toBe(new Date(NOW + 2 * 6377 * 12_000).toISOString());
    vi.stubGlobal("fetch", network(4400n));
    expect((await readClearinghouseWallet(ADDRESS, {}, NOW)).returns_at).toBe(new Date(NOW).toISOString());
  });

  it("says nothing of the RPC's address when it doesn't answer, since a key is often in it", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed: https://rpc.example/key"))));
    await expect(readClearinghouseWallet(ADDRESS, { rpc: "https://rpc.example/key" })).rejects.toThrow(/^Arbitrum One didn't answer$/);
  });
});
