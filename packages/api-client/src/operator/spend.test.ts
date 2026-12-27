import { describe, expect, it } from "vitest";

import { leftInEth, spendStanding } from "./spend";

const usd = (amount: string) => ({ amount, currency: "USD" });
const fund = (funded: string, spent: string) => ({ funded: usd(funded), spent: usd(spent) });
/** Fourteen days, all quiet but the ones given. */
const fortnight = (...busy: number[]) => [...busy, ...Array.from({ length: 14 - busy.length }, () => 0)];
const steady = (amount: number) => Array.from({ length: 14 }, () => amount);

describe("what is left to pay the network with", () => {
  it("adds up every fund, and is blocked at nothing", () => {
    expect(spendStanding([fund("100", "40"), fund("20", "5")])).toEqual({ left_usd: 75, funded_usd: 120, state: "active", risk: null, days_left: null });
    expect(spendStanding([fund("100", "100")], { perDay: steady(1) })).toEqual({ left_usd: 0, funded_usd: 100, state: "blocked", risk: null, days_left: null });
    expect(spendStanding([])).toEqual({ left_usd: 0, funded_usd: 0, state: "blocked", risk: null, days_left: null });
  });

  it("doesn't call a small balance low when it lasts for weeks", () => {
    const standing = spendStanding([fund("20", "4.27")], { perDay: fortnight(1.7, 2.3, 0.18) });
    expect(standing).toMatchObject({ left_usd: 15.73, state: "active", risk: null });
    expect(standing.days_left).toBeCloseTo(52.7, 1);
  });

  it("is at risk with less than a week left at the recent average, however much that is", () => {
    expect(spendStanding([fund("1000", "301")], { perDay: steady(100) })).toMatchObject({ state: "at_risk", risk: "pace" });
    expect(spendStanding([fund("1000", "300")], { perDay: steady(100) })).toMatchObject({ state: "active", days_left: 7 });
  });

  it("is at risk when a few days like the busiest would finish it", () => {
    expect(spendStanding([fund("30", "1")], { perDay: fortnight(10) })).toMatchObject({ state: "at_risk", risk: "busy_days" });
    expect(spendStanding([fund("30", "0")], { perDay: fortnight(10) })).toMatchObject({ state: "active" });
  });

  it("is at risk under the amount the config names, and has no amount of its own", () => {
    expect(spendStanding([fund("100", "90")])).toMatchObject({ state: "active" });
    expect(spendStanding([fund("100", "90")], { lowUsd: 25 })).toMatchObject({ state: "at_risk", risk: "mark" });
    expect(spendStanding([fund("100", "90")], { lowUsd: 5 })).toMatchObject({ state: "active" });
  });

  it("gives no time left when nothing was spent lately", () => {
    expect(spendStanding([fund("10", "0")], { perDay: steady(0) })).toMatchObject({ state: "active", days_left: null });
  });

  it("is never more than the wallet that pays has, and is low when that is", () => {
    const grants = [fund("20", "8")];
    expect(spendStanding(grants, { walletUsd: 25 })).toEqual(spendStanding(grants));
    expect(spendStanding(grants, { walletUsd: 4.5, perDay: steady(1) })).toMatchObject({ left_usd: 4.5, funded_usd: 20, state: "at_risk" });
    expect(spendStanding(grants, { walletUsd: 0 })).toMatchObject({ left_usd: 0, state: "blocked" });
  });
});

describe("what is left in ETH", () => {
  const wallet = { usd: 50, eth: "0.0250" };

  it("is what the wallet has, or the part of it jobs may still spend", () => {
    expect(leftInEth(50, wallet)).toBe("0.0250");
    expect(leftInEth(20, wallet)).toBe("0.0100");
    expect(leftInEth(0, wallet)).toBe("0.0000");
    expect(leftInEth(0, { usd: 0, eth: "0.0000" })).toBe("0.0000");
  });
});
