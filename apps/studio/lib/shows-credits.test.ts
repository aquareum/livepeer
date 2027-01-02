import { describe, expect, it } from "vitest";

import { showsCredits } from "./shows-credits";

describe("what a gateway shows its customers", () => {
  it("goes by what the gateway says", () => {
    expect(showsCredits("dollars", "merchant")).toBe(false);
    expect(showsCredits("credits", "merchant")).toBe(true);
  });

  it("reads one of an earlier version by who pays", () => {
    expect(showsCredits(undefined, "owner")).toBe(false);
    expect(showsCredits(undefined, "merchant")).toBe(true);
  });
});
