import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const engine = vi.hoisted(() => ({ listGrants: vi.fn(), getOverview: vi.fn(), requireOperator: vi.fn() }));
vi.mock("./client", () => ({
  // What the sample wallet has follows these: more than is left in any of the tests.
  paymentProvider: async () => ({ budgets: { listGrants: async () => [{ funded: { amount: "1000", currency: "USD" }, spent: { amount: "0", currency: "USD" } }] } }),
  requireOperator: engine.requireOperator,
  buildReaderClient: async () => ({ provider: { budgets: { listGrants: engine.listGrants } }, getOverview: engine.getOverview }),
}));
vi.mock("../instance", () => ({ instance: async () => ({}) }));

import { useTestDatabase } from "../data/testing";
import { GET } from "../../app/console/funding/left/route";
import { forgetStanding, keptStanding, readStanding } from "./funding";

const grant = (spent: string) => [{ funded: { amount: "100", currency: "USD" }, spent: { amount: spent, currency: "USD" } }];

useTestDatabase();

describe("what is left, for the sidebar", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    forgetStanding();
    engine.listGrants.mockResolvedValue(grant("40"));
    engine.getOverview.mockResolvedValue({ data: { series: [{ wholesale_usd: 10 }, { wholesale_usd: 10 }] } });
    engine.requireOperator.mockResolvedValue({ role: "viewer" });
  });

  it("is read once a minute however many pages ask, and again once money is added", async () => {
    expect(await keptStanding(0)).toMatchObject({ left_usd: 60, days_left: 6, state: "at_risk" });
    await keptStanding(59_000);
    expect(engine.listGrants).toHaveBeenCalledTimes(1);
    await keptStanding(60_000);
    expect(engine.listGrants).toHaveBeenCalledTimes(2);
    forgetStanding();
    await keptStanding(60_001);
    expect(engine.listGrants).toHaveBeenCalledTimes(3);
  });

  it("doesn't keep a failure, and does without the pace when only that can't be read", async () => {
    engine.listGrants.mockRejectedValueOnce(new Error("down"));
    await expect(keptStanding(0)).rejects.toThrow("down");
    engine.getOverview.mockRejectedValueOnce(new Error("down"));
    expect(await keptStanding(1)).toMatchObject({ left_usd: 60, days_left: null });
  });

  it("isn't sure there is enough while the pace can't be read, and is sure when nothing is left", async () => {
    const client = { provider: { budgets: { listGrants: engine.listGrants } }, getOverview: engine.getOverview } as unknown as Parameters<typeof readStanding>[0];
    engine.getOverview.mockRejectedValue(new Error("down"));
    expect(await readStanding(client)).toMatchObject({ standing: { state: "active" }, sure: false });
    engine.listGrants.mockResolvedValue(grant("100"));
    expect(await readStanding(client)).toMatchObject({ standing: { state: "blocked" }, sure: true });
  });

  it("is told to the people who run the instance and nobody else", async () => {
    expect(await (await GET()).json()).toMatchObject({ left_usd: 60 });
    engine.requireOperator.mockRejectedValueOnce(new Error("Operator role required"));
    const refused = await GET();
    expect([refused.status, await refused.text()]).toEqual([404, ""]);
    forgetStanding();
    engine.listGrants.mockRejectedValueOnce(new Error("down"));
    expect((await GET()).status).toBe(503);
  });
});
