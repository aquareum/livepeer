import { moneyAdded } from "@livepeer/api-client";
import { schema } from "@livepeer/db";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { testDatabase, useTestDatabase } from "../data/testing";
import { listFundingReadings, noteFunding } from "./funding-readings";

useTestDatabase();
beforeEach(async () => {
  vi.stubEnv("MOCK_ONLY", "");
  await testDatabase().delete(schema.fundingReadings);
});

const grant = (usd: number, id = "g") => ({ id, funded: { amount: usd.toFixed(6), currency: "USD" } });
const on = (day: number) => new Date(Date.UTC(2026, 10, day, 12));
const kept = async () => (await listFundingReadings()).map(({ grant_id: id, funded_usd: usd, eth, seen_at: at }) => [id, usd, eth, at.slice(0, 10)]).sort((a, b) => Number(a[1]) - Number(b[1]));

describe("writing down what the funds were given", () => {
  it("keeps a total once, with the day it was first seen", async () => {
    await noteFunding([grant(50)], null, on(1));
    await noteFunding([grant(50)], null, on(2));
    await noteFunding([grant(75.5)], null, on(3));
    expect(await kept()).toEqual([["g", 50, null, "2026-11-01"], ["g", 75.5, null, "2026-11-03"]]);
  });

  it("keeps one line when two looks see the same rise at once, and adds the ETH whichever came first", async () => {
    await noteFunding([grant(50)], null, on(1));
    await Promise.all([noteFunding([grant(75)], null, on(2)), noteFunding([grant(75)], "0.0125", on(2))]);
    expect(await kept()).toEqual([["g", 50, null, "2026-11-01"], ["g", 75, "0.0125", "2026-11-02"]]);
    await noteFunding([grant(75)], null, on(3));
    expect((await kept())[1]).toEqual(["g", 75, "0.0125", "2026-11-02"]);
  });

  it("adds the ETH to a total already kept on sample data too", async () => {
    vi.stubEnv("MOCK_ONLY", "1");
    await noteFunding([grant(10, "tried")], null, on(1));
    await noteFunding([grant(10, "tried")], "0.0050", on(2));
    expect((await kept()).filter(([id]) => id === "tried")).toEqual([["tried", 10, "0.0050", "2026-11-01"]]);
  });

  it("says what came in from what it kept", async () => {
    await noteFunding([grant(0.01)], null, on(1));
    await noteFunding([grant(50.01)], "0.0250", on(2));
    await noteFunding([grant(50.01), grant(20, "late")], null, on(4));
    expect(moneyAdded(await listFundingReadings())).toMatchObject({ since: 0, additions: [{ usd: 50, eth: "0.0250" }, { usd: 20, eth: null }] });
  });

  it("never stops what it is beside", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(noteFunding([undefined as never])).resolves.toBeUndefined();
    expect(said).toHaveBeenCalledOnce();
    said.mockRestore();
  });
});
