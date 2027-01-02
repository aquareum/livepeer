import { describe, expect, it } from "vitest";

import { typedLimits, usualDaily } from "./limit-fields";

const credits = { inCredits: true, creditsPerUsd: 100 };
const dollars = { inCredits: false, creditsPerUsd: 100 };

describe("an agent's daily limit, as it is offered", () => {
  it("starts at a fifth of the month's, and at a dollar's worth without one", () => {
    expect([usualDaily("500", credits), usualDaily("", credits), usualDaily("2", credits)]).toEqual(["100", "100", "1"]);
    expect([usualDaily("5", dollars), usualDaily("", dollars), usualDaily("0.99", dollars), usualDaily("0.01", dollars)]).toEqual(["1", "1", "0.2", "0.01"]);
  });

  it("is none when it was never added", () => {
    const form = new FormData();
    form.set("limit", "500");
    expect(typedLimits(form)).toEqual({ month: "500", day: "", inCredits: false });
    form.set("limit_unit", "credits");
    expect(typedLimits(form).inCredits).toBe(true);
  });
});
