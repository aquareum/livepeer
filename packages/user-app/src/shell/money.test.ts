import { describe, expect, it } from "vitest";

import { amountOf, balanceOf } from "./money";

describe("an amount", () => {
  it("is in credits where people buy them, and in dollars where the owner pays", () => {
    expect(amountOf(1250, { ownerPays: false, creditsPerUsd: 100, usageInAdmin: false })).toBe("1,250 credits");
    expect(amountOf(1, { ownerPays: false, creditsPerUsd: 100, usageInAdmin: false })).toBe("1 credit");
    expect(amountOf(1250, { ownerPays: true, creditsPerUsd: 100, usageInAdmin: false })).toBe("$12.50");
    expect(amountOf(50, { ownerPays: true, creditsPerUsd: 1000, usageInAdmin: false })).toBe("$0.05");
    // A tenth of a cent is said where there is one: a picture can cost this.
    expect(amountOf(2.4, { ownerPays: true, creditsPerUsd: 100, usageInAdmin: false })).toBe("$0.024");
    // A chat reply costs far less, and never reads as nothing.
    expect(amountOf(0.012, { ownerPays: true, creditsPerUsd: 100, usageInAdmin: false })).toBe("$0.00012");
  });

  it("says what is left to the cent below, so never more than there is", () => {
    expect(balanceOf(497.6, { ownerPays: true, creditsPerUsd: 100, usageInAdmin: false })).toBe("$4.97");
    expect(balanceOf(500, { ownerPays: true, creditsPerUsd: 1000, usageInAdmin: false })).toBe("$0.50");
    expect(balanceOf(497, { ownerPays: false, creditsPerUsd: 100, usageInAdmin: false })).toBe("497");
  });
});
