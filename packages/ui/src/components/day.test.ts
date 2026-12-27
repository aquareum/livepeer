import { describe, expect, it } from "vitest";

import { dayOf } from "./day";

const now = new Date(2026, 11, 27, 9, 0);
const at = (...when: [number, number, number, number, number]) => new Date(...when).toISOString();

describe("dayOf", () => {
  it("says a day the way a person would", () => {
    expect(dayOf(now.toISOString(), now)).toBe("just now");
    expect(dayOf(at(2026, 11, 27, 0, 5), now)).toBe("today");
    expect(dayOf(at(2026, 11, 26, 23, 55), now)).toBe("yesterday");
    expect(dayOf(at(2026, 11, 4, 12, 0), now)).toBe("Dec 4");
    expect(dayOf(at(2025, 11, 4, 12, 0), now)).toBe("Dec 4, 2025");
  });

  it("says the date where the reader's own day isn't known", () => {
    expect(dayOf("2026-12-27T08:00:00.000Z", null)).toBe("Dec 27");
  });
});
