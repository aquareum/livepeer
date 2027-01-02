import { describe, expect, it } from "vitest";

import { limitFrom, usualLimit } from "./limit";

const credits = { inCredits: true, creditsPerUsd: 100 };
const dollars = { inCredits: false, creditsPerUsd: 100 };

describe("an agent's spending limit, as typed", () => {
  it("is read in what the page showed: dollars, or credits", () => {
    expect(limitFrom(" 500 ", credits)).toBe(500);
    expect(limitFrom("2.50", dollars)).toBe(250);
    expect(limitFrom(String(usualLimit(credits)), credits)).toBe(limitFrom(String(usualLimit(dollars)), dollars));
  });

  it("is no limit when nothing is typed, and nothing at all when it isn't an amount", () => {
    expect(limitFrom("", credits)).toBeNull();
    for (const typed of ["0", "2.5", "-1", "many"]) expect(limitFrom(typed, credits), typed).toBeUndefined();
    expect(limitFrom("0.001", dollars)).toBeUndefined();
    expect(limitFrom("5", { creditsPerUsd: 100 } as typeof dollars)).toBeUndefined();
  });
});
