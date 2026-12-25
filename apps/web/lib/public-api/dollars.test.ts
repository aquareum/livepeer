import { describe, expect, it } from "vitest";

import { inDollars, usdOf } from "./dollars";

describe("amounts where the owner pays", () => {
  it("are written with cents, and more places only when they are needed", () => {
    expect([usdOf(55, 100), usdOf(1250, 100), usdOf(0, 100), usdOf(5, 1000)]).toEqual(["0.55", "12.50", "0.00", "0.005"]);
  });

  const usage = { summary: { credits: 55, jobs: 1, by_app: [{ app: "a", credits: 55, jobs: 1 }] }, entries: [{ credits_charged: 4, credits_final: true }] };

  it("are added beside the credits, or take their place for an agent", () => {
    expect(inDollars(usage, 100, { only: false })).toEqual({ summary: { credits: 55, usd: "0.55", jobs: 1, by_app: [{ app: "a", credits: 55, usd: "0.55", jobs: 1 }] }, entries: [{ credits_charged: 4, charged_usd: "0.04", credits_final: true }] });
    expect(JSON.stringify(inDollars(usage, 100, { only: true }))).not.toContain("credit");
    expect(inDollars({ failure: { code: "insufficient_credits" }, credits: null }, 100, { only: true })).toEqual({ failure: { code: "insufficient_budget" }, usd: null });
  });

  it("leave what a caller sent and what a capability answered alone", () => {
    const run = { request: { credits: 3 }, response: { credits: 9 }, credits_charged: 1 };
    expect(inDollars(run, 100, { only: true })).toEqual({ request: { credits: 3 }, response: { credits: 9 }, charged_usd: "0.01" });
  });
});
