import { describe, expect, it } from "vitest";

import { buyerContact, mockEthSeller } from "./eth-seller";

describe("who is buying ETH", () => {
  it("takes a US phone number however it is typed, and no other", () => {
    for (const typed of ["4155550132", "(415) 555-0132", "+1 415.555.0132", "1-415-555-0132"]) expect(buyerContact("phone", typed)).toBe("+14155550132");
    for (const typed of ["", "555-0132", "+44 20 7946 0958", "0155550132", "415555013a"]) expect(buyerContact("phone", typed)).toBeNull();
  });

  it("takes an email address", () => {
    expect(buyerContact("email", " jo@example.com ")).toBe("jo@example.com");
    for (const typed of ["", "jo", "jo@example", "jo rivera@example.com"]) expect(buyerContact("email", typed)).toBeNull();
  });
});

describe("the sample seller", () => {
  it("says all that is paid on top of what the ETH is worth", async () => {
    expect(await mockEthSeller.quote(50)).toEqual({ usd: 50, adds_usd: 2.84, total_usd: 52.84 });
  });

  it("has one code that is wrong", async () => {
    const check = await mockEthSeller.sendCode("email", "jo@example.com");
    expect(await mockEthSeller.checkCode(check, "000000")).toBe(false);
    expect(await mockEthSeller.checkCode(check, "123456")).toBe(true);
  });
});
