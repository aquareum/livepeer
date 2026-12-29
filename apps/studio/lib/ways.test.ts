import { describe, expect, it } from "vitest";

import { priceSentence, waysIn } from "./ways";

describe("the buttons a sign-in starts from", () => {
  it("are three at most, with one that leads to every other way", () => {
    expect(waysIn(["email", "passkey", "google", "apple", "discord", "coinbase", "wallet"])).toEqual(["google", "apple", "email"]);
    expect(waysIn(["passkey", "discord"])).toEqual(["discord", "passkey"]);
    expect(waysIn(["google", "apple", "discord", "coinbase"])).toEqual(["google", "apple", "discord"]);
    expect(waysIn(["email"])).toEqual(["email"]);
    expect(waysIn([])).toEqual([]);
  });
});

describe("a gateway's price as a sentence", () => {
  it("is the listing's words, said whole", () => {
    expect(priceSentence("Free to start")).toBe("It’s free to start.");
    expect(priceSentence("Pay for what you make")).toBe("Pay for what you make.");
    expect(priceSentence("Free for a month!")).toBe("Free for a month!");
  });
});
