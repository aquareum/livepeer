import { describe, expect, it } from "vitest";

import { clockIn, dateIn, isTimeZone, lastDays, momentIn, rangeBefore, stepsOf } from "./calendar";

const NEW_YORK = "America/New_York";
const iso = (dates: Date[]) => dates.map((date) => date.toISOString());

describe("days where the reader is", () => {
  it("begins today at the reader's midnight, whatever the date is elsewhere", () => {
    // Half past ten in the evening of the 26th in New York is already the 27th in UTC and in Tokyo.
    const now = new Date("2026-12-27T03:30:00Z");
    expect(stepsOf("today", NEW_YORK, now)[0]?.toISOString()).toBe("2026-12-26T05:00:00.000Z");
    expect(stepsOf("today", "Asia/Tokyo", now)[0]?.toISOString()).toBe("2026-12-26T15:00:00.000Z");
    expect(dateIn(NEW_YORK, now)).toBe("2026-12-26");
    expect(dateIn("Asia/Tokyo", now)).toBe("2026-12-27");
  });

  it("has as many steps as a range has hours, days or months", () => {
    const now = new Date("2026-03-15T12:00:00Z");
    expect(stepsOf("today", "UTC", now)).toHaveLength(24);
    expect(stepsOf("week", "UTC", now).map((day) => dateIn("UTC", day))).toEqual(["2026-03-09", "2026-03-10", "2026-03-11", "2026-03-12", "2026-03-13", "2026-03-14", "2026-03-15"]);
    expect(stepsOf("month", "UTC", now)).toHaveLength(30);
    expect(iso(stepsOf("year", "UTC", now)).at(0)).toBe("2025-04-01T00:00:00.000Z");
    expect(iso(stepsOf("year", "UTC", now)).at(-1)).toBe("2026-03-01T00:00:00.000Z");
  });

  it("keeps to midnight across the day the clocks change", () => {
    // They go forward on 8 March 2026 and back on 1 November 2026 in New York.
    expect(iso(lastDays(NEW_YORK, 3, new Date("2026-03-09T16:00:00Z")))).toEqual(["2026-03-07T05:00:00.000Z", "2026-03-08T05:00:00.000Z", "2026-03-09T04:00:00.000Z"]);
    expect(iso(lastDays(NEW_YORK, 2, new Date("2026-11-02T16:00:00Z")))).toEqual(["2026-11-01T04:00:00.000Z", "2026-11-02T05:00:00.000Z"]);
    const short = stepsOf("today", NEW_YORK, new Date("2026-03-08T16:00:00Z"));
    expect([...short].sort((a, b) => a.getTime() - b.getTime())).toEqual(short);
  });

  it("goes back by the calendar for what came before", () => {
    const now = new Date("2026-03-09T16:20:00Z");
    expect(rangeBefore("today", NEW_YORK, now).toISOString()).toBe("2026-03-08T16:20:00.000Z");
    expect(rangeBefore("week", NEW_YORK, now).toISOString()).toBe("2026-03-02T17:20:00.000Z");
    expect(clockIn(NEW_YORK, rangeBefore("year", NEW_YORK, now))).toEqual({ year: 2025, month: 2, day: 9, hour: 12, minute: 20 });
  });

  it("finds the moment a clock says, and knows what is a time zone", () => {
    expect(momentIn("Asia/Kolkata", { year: 2026, month: 0, day: 1, hour: 0, minute: 0 }).toISOString()).toBe("2025-12-31T18:30:00.000Z");
    expect(isTimeZone(NEW_YORK)).toBe(true);
    expect(isTimeZone("Mars/Olympus")).toBe(false);
    expect(isTimeZone("<script>")).toBe(false);
  });
});
