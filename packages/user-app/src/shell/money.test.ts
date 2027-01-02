import { describe, expect, it } from "vitest";

import { amountOf, balanceOf } from "./money";

describe("an amount", () => {
  it("is in dollars, and in credits to customers whose owner chose those", () => {
    expect(amountOf(1250, { inCredits: true, creditsPerUsd: 100 })).toBe("1,250 credits");
    expect(amountOf(1, { inCredits: true, creditsPerUsd: 100 })).toBe("1 credit");
    expect(amountOf(1250, { inCredits: false, creditsPerUsd: 100 })).toBe("$12.50");
    expect(amountOf(50, { inCredits: false, creditsPerUsd: 1000 })).toBe("$0.05");
    // A tenth of a cent is said where there is one: a picture can cost this.
    expect(amountOf(2.4, { inCredits: false, creditsPerUsd: 100 })).toBe("$0.024");
    // A chat reply costs far less, and never reads as nothing.
    expect(amountOf(0.012, { inCredits: false, creditsPerUsd: 100 })).toBe("$0.00012");
  });

  it("says what is left to the cent below, so never more than there is", () => {
    expect(balanceOf(497.6, { inCredits: false, creditsPerUsd: 100 })).toBe("$4.97");
    expect(balanceOf(500, { inCredits: false, creditsPerUsd: 1000 })).toBe("$0.50");
    expect(balanceOf(497, { inCredits: true, creditsPerUsd: 100 })).toBe("497 credits");
  });
});
