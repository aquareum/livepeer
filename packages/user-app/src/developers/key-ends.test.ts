import { describe, expect, it } from "vitest";

import { DAY_MS, dayValue, endOfDayValue, endsWords } from "./key-ends";

const NOW = new Date(2026, 11, 31, 9).getTime();

describe("when a key ends", () => {
  it("lasts to the end of the day that was chosen", () => {
    const ends = endOfDayValue("2027-01-30") as string;
    expect(dayValue(Date.parse(ends))).toBe("2027-01-30");
    expect(dayValue(Date.parse(ends) + 1)).toBe("2027-01-31");
    expect(endOfDayValue("")).toBeNull();
    expect(endOfDayValue("2027-13-40")).toBeNull();
  });

  it("says the day, then how long is left in its last week, then that it is over", () => {
    const at = (ms: number) => endsWords(new Date(NOW + ms).toISOString(), NOW);
    expect(at(30 * DAY_MS)).toEqual({ words: "until Jan 30", soon: false });
    expect(at(364 * DAY_MS)).toEqual({ words: "until Dec 30, 2027", soon: false });
    expect(at(3.5 * DAY_MS)).toEqual({ words: "3 days left", soon: true });
    expect(at(DAY_MS / 2)).toEqual({ words: "less than a day left", soon: true });
    expect(at(-DAY_MS)).toEqual({ words: "ended Dec 30", soon: false });
  });
});
