import { afterEach, describe, expect, it, vi } from "vitest";

import { readClearinghouseFunds, readEthPrice } from "./clearinghouse";

const word = (value: bigint) => value.toString(16).padStart(64, "0");
const answer = (...values: bigint[]) => ({ jsonrpc: "2.0", id: 1, result: `0x${values.map(word).join("")}` });

afterEach(() => vi.unstubAllGlobals());

describe("a self-hosted clearinghouse's wallet", () => {
  it("is read by its public address alone, in ETH and dollars", async () => {
    const asked: Array<{ to: string; data: string }> = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      const { params } = JSON.parse(String(init.body)) as { params: [{ to: string; data: string }] };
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
