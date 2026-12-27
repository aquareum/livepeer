import type { MoneySeries } from "@livepeer/api-client";
import { describe, expect, it } from "vitest";

import { flowing } from "../../../packages/console/src/components/flow";
import { changeSince } from "../../../packages/console/src/components/money-card";
import { comesTo, stepName } from "../../../packages/console/src/components/money-lines";

const series = (range: MoneySeries["range"], starts: string[], cost: number[]): MoneySeries => ({
  range,
  time_zone: "America/New_York",
  revenue_estimated: true,
  before: null,
  steps: starts.map((at, index) => ({ at, revenue_usd: 0, wholesale_usd: cost[index] ?? 0, later: false })),
});

describe("the line Home draws", () => {
  it("goes through every value and never past the ones beside it", () => {
    const values = [2, 5, 1, 1, 8, 3];
    const line = flowing(values);
    values.forEach((value, index) => expect(line[(index * (line.length - 1)) / (values.length - 1)]).toBeCloseTo(value, 6));
    line.forEach((value, place) => {
      const step = Math.min(values.length - 2, Math.floor((place / (line.length - 1)) * (values.length - 1)));
      const [a, b] = [values[step]!, values[step + 1]!];
      expect(value).toBeGreaterThanOrEqual(Math.min(a, b) - 1e-9);
      expect(value).toBeLessThanOrEqual(Math.max(a, b) + 1e-9);
    });
  });

  it("has a line of the same length for one value, or none, so any can turn into any other", () => {
    expect(new Set([flowing([]), flowing([4]), flowing([1, 2, 3])].map((line) => line.length)).size).toBe(1);
    expect(new Set(flowing([4]))).toEqual(new Set([4]));
  });
});

describe("the figures above it", () => {
  const days = ["2026-12-25T05:00:00Z", "2026-12-26T05:00:00Z"];

  it("adds today up as it goes, and lets a day stand for itself", () => {
    const cost = (step: { wholesale_usd: number }) => step.wholesale_usd;
    expect(comesTo(series("today", days, [2, 3]), cost)).toEqual({ each: [2, 5], total: 5 });
    expect(comesTo(series("week", days, [2, 3]), cost)).toEqual({ each: [2, 3], total: 5 });
  });

  it("names a step where the figures were counted", () => {
    expect(stepName(series("week", days, []), 0)).toBe("Fri, Dec 25");
    expect(stepName(series("week", days, []), 1)).toBe("Today");
    const today = series("today", ["2026-12-26T20:00:00Z", "2026-12-26T21:00:00Z"], []);
    expect(stepName(today, 0)).toMatch(/^By 4\sPM$/);
    // The hour it is isn't over, so nothing can be said to be by its end.
    expect(stepName(today, 1)).toBe("So far");
    expect(stepName(series("year", ["2026-12-01T05:00:00Z"], []), 0)).toBe("December 2026");
  });

  it("compares with the time before, and says the length where a comparison means nothing", () => {
    expect(changeSince({ now: 12, before: 7, range: "week" })).toEqual({ by: "Up 71%", on: "on last week" });
    expect(changeSince({ now: 6, before: 8, range: "today" })).toEqual({ by: "Down 25%", on: "on this time yesterday" });
    expect(changeSince({ now: 8, before: 8, range: "month" })).toEqual({ by: "Same", on: "as last month" });
    expect(changeSince({ now: 8, before: null, range: "year" })).toBe("12 months");
    expect(changeSince({ now: -1, before: 5, range: "week" })).toBe("7 days");
    expect(changeSince({ now: 5, before: -1, range: "week" })).toBe("7 days");
  });
});
