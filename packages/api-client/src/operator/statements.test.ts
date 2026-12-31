import { describe, expect, it } from "vitest";

import { additionsIn, isOpen, lastMonths, linesOf, moneyAdded, monthWindow, statementMonth, type FundingReading } from "./statements";

const reading = (seen_at: string, funded_usd: number, grant_id = "g", eth: string | null = null): FundingReading => ({ grant_id, seen_at, funded_usd, eth });
const NOW = new Date("2027-01-10T00:00:00Z");
const spent = (usd: number, jobs = 0) => ({ usd, jobs });

describe("months", () => {
  it("are calendar months in UTC, newest first across a new year", () => {
    expect(lastMonths(3, NOW)).toEqual(["2027-01", "2026-12", "2026-11"]);
    expect(monthWindow("2026-12")).toEqual({ start: new Date("2026-12-01T00:00:00Z"), end: new Date("2027-01-01T00:00:00Z") });
    for (const wrong of ["2026-13", "2026-1", "november", "2026-11/..", ""]) expect(monthWindow(wrong)).toBeNull();
  });
  it("close an hour after they end, once the last costs are in", () => {
    expect(isOpen("2026-12", new Date("2027-01-01T00:30:00Z"))).toBe(true);
    expect(isOpen("2026-12", new Date("2027-01-01T01:00:00Z"))).toBe(false);
  });
});

describe("a month's money", () => {
  it("starts with what the one before ended with, and adds up", () => {
    const record = moneyAdded([reading("2026-10-05T00:00:00Z", 0.01), reading("2026-10-06T00:00:00Z", 100.01), reading("2026-11-04T00:00:00Z", 600.01, "g", "0.25")]);
    const october = statementMonth("2026-10", spent(0), spent(10.004, 5), record, NOW);
    const november = statementMonth("2026-11", spent(10.004, 5), spent(30.0149, 9), record, NOW);
    expect(october).toMatchObject({ start_cents: 1, added_cents: 10_000, spent_cents: 1000, left_cents: 9001, jobs: 5 });
    expect(november.start_cents).toBe(october.left_cents);
    expect((november.start_cents ?? 0) + (november.added_cents ?? 0) - november.spent_cents).toBe(november.left_cents);
    expect(additionsIn("2026-11", record)).toEqual([{ at: "2026-11-04T00:00:00Z", cents: 50_000, eth: "0.25" }]);
  });
  it("says nothing of money that came in before anyone wrote it down", () => {
    const record = moneyAdded([reading("2026-12-31T00:00:00Z", 40)]);
    expect(statementMonth("2026-11", spent(0), spent(5), record, NOW)).toMatchObject({ start_cents: null, added_cents: null, left_cents: null, spent_cents: 500 });
    expect(statementMonth("2026-12", spent(5), spent(8), record, NOW)).toMatchObject({ start_cents: null, added_cents: null, left_cents: 3200 });
    expect(statementMonth("2027-01", spent(8), spent(9), record, NOW)).toMatchObject({ start_cents: 3200, added_cents: 0, left_cents: 3100, open: true });
    expect(statementMonth("2026-12", spent(5), spent(8), moneyAdded([]), NOW).left_cents).toBeNull();
  });
  it("counts a fund made later as money added", () => {
    const { additions, first_usd } = moneyAdded([reading("2026-11-01T00:00:00Z", 10, "a"), reading("2026-11-01T00:00:00Z", 5, "b"), reading("2026-11-09T00:00:00Z", 7, "c")]);
    expect(first_usd).toBe(15);
    expect(additions).toEqual([{ at: "2026-11-09T00:00:00Z", usd: 7, eth: null }]);
  });
});

describe("a statement's lines", () => {
  const sum = (lines: ReadonlyArray<{ cents: number }>) => lines.reduce((total, line) => total + line.cents, 0);
  it("add up to the total to the cent", () => {
    const rows = [0.333, 0.333, 0.334, 0.004].map((amount, index) => ({ id: String(index), name: String(index), jobs: 1, spent: amount }));
    const lines = linesOf(rows, { cents: 100, jobs: 4 }, "Everyone else");
    expect(sum(lines)).toBe(100);
    expect(lines).toHaveLength(4);
  });
  it("name what they don't account for", () => {
    const lines = linesOf([{ id: "a", name: "Ada", jobs: 3, spent: 2.5 }], { cents: 900, jobs: 10 }, "Everyone else");
    expect(lines).toEqual([{ id: "a", name: "Ada", jobs: 3, cents: 250 }, { id: "", name: "Everyone else", jobs: 7, cents: 650 }]);
    expect(linesOf([], { cents: 5, jobs: 1 }, "Everyone else")).toEqual([{ id: "", name: "Everyone else", jobs: 1, cents: 5 }]);
  });
  it("never come to more than the total", () => {
    expect(sum(linesOf([{ id: "a", name: "Ada", jobs: 1, spent: 1 }, { id: "b", name: "Bo", jobs: 1, spent: 1 }], { cents: 199, jobs: 2 }, "Everyone else"))).toBe(199);
  });
});
