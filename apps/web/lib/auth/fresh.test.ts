import { describe, expect, it } from "vitest";

import { CHANGE_HOURS, FRESH_SECONDS, isFresh, mayChange, signInAgainPath } from "./fresh";

const NOW = Date.parse("2026-11-25T09:00:00Z");

describe("a recent sign-in", () => {
  it("is one the provider timed within the last five minutes", () => {
    expect(isFresh(NOW / 1000, NOW)).toBe(true);
    expect(isFresh(NOW / 1000 - FRESH_SECONDS, NOW)).toBe(true);
    expect(isFresh(NOW / 1000 - FRESH_SECONDS - 1, NOW)).toBe(false);
  });

  it("is never one the provider didn't time", () => {
    expect(isFresh(null, NOW)).toBe(false);
    expect(isFresh(undefined, NOW)).toBe(false);
  });
});

describe("a sign-in recent enough for an operator's change", () => {
  const hours = (count: number) => NOW / 1000 - count * 3600;

  it("is one from the last eight hours, however long the session has run", () => {
    expect(mayChange({ authenticatedAt: hours(1), startedAt: hours(1) }, NOW)).toBe(true);
    expect(mayChange({ authenticatedAt: hours(CHANGE_HOURS), startedAt: hours(CHANGE_HOURS) }, NOW)).toBe(true);
    expect(mayChange({ authenticatedAt: hours(CHANGE_HOURS) - 1, startedAt: hours(CHANGE_HOURS) - 1 }, NOW)).toBe(false);
    // A session made just now from a sign-in the provider had from yesterday is no more recent for it.
    expect(mayChange({ authenticatedAt: hours(24), startedAt: hours(0) }, NOW)).toBe(false);
  });

  it("goes by when the session began where the provider doesn't say", () => {
    expect(mayChange({ authenticatedAt: null, startedAt: hours(2) }, NOW)).toBe(true);
    expect(mayChange({ startedAt: hours(9) }, NOW)).toBe(false);
  });

  it("is asked for again at the page the person was on", () => {
    expect(signInAgainPath("/console/customers?q=priya")).toBe("/auth/start?fresh=1&next=%2Fconsole%2Fcustomers%3Fq%3Dpriya");
  });
});
