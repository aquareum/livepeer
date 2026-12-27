import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const engine = vi.hoisted(() => ({ getMoneySeries: vi.fn(), requireOperator: vi.fn(), readerZone: vi.fn(), buildReaderClient: vi.fn() }));
vi.mock("./client", () => ({ requireOperator: engine.requireOperator, buildReaderClient: engine.buildReaderClient }));
// The package's front door brings every screen with it.
vi.mock("@livepeer/console", () => import("../../../../packages/console/src/components/range"));
vi.mock("../reader-zone", () => ({ readerZone: engine.readerZone }));

import { NextRequest } from "next/server";

import { GET } from "../../app/console/costs/over-time/route";
import { keptMoney } from "./money";

const ask = (query: string) => GET(new NextRequest(`http://localhost/console/costs/over-time${query}`));

describe("the figures for Home's chart", () => {
  // Each test is long after the one before, so that nothing is left from it.
  let now = 0;
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ now: (now += 3_600_000), toFake: ["Date"] });
    engine.buildReaderClient.mockResolvedValue({ getMoneySeries: engine.getMoneySeries });
    engine.getMoneySeries.mockImplementation(async (range: string) => ({ data: { range }, source: "live" }));
    engine.requireOperator.mockResolvedValue({ role: "viewer" });
    engine.readerZone.mockResolvedValue("America/New_York");
  });

  it("are read once a minute for each range and time zone", async () => {
    await Promise.all([keptMoney("week", "Asia/Tokyo", now), keptMoney("week", "Asia/Tokyo", now + 59_000)]);
    expect(engine.getMoneySeries).toHaveBeenCalledTimes(1);
    expect(engine.buildReaderClient).toHaveBeenCalledWith("Asia/Tokyo");
    await keptMoney("week", "America/New_York", now);
    await keptMoney("year", "Asia/Tokyo", now);
    expect(engine.getMoneySeries).toHaveBeenCalledTimes(3);
    await keptMoney("week", "Asia/Tokyo", now + 60_000);
    expect(engine.getMoneySeries).toHaveBeenCalledTimes(4);
  });

  it("are asked for again after a failure", async () => {
    engine.getMoneySeries.mockRejectedValueOnce(new Error("down"));
    expect((await ask("?range=month")).status).toBe(503);
    expect(await (await ask("?range=month")).json()).toEqual({ range: "month" });
  });

  it("are for the people who run the instance, and for a range there is", async () => {
    expect((await ask("?range=decade")).status).toBe(404);
    expect((await ask("")).status).toBe(404);
    engine.requireOperator.mockRejectedValueOnce(new Error("Operator role required"));
    const refused = await ask("?range=today");
    expect([refused.status, await refused.text()]).toEqual([404, ""]);
    expect(engine.getMoneySeries).not.toHaveBeenCalled();
  });
});
