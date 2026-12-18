import { describe, expect, it } from "vitest";

import { hasOwnBrand, preset } from "./index";

describe("whether an instance has its own brand", () => {
  const { name, logo = {} } = preset("full");

  it("says no for both starting points", () => {
    expect(hasOwnBrand(preset("full"))).toBe(false);
    expect(hasOwnBrand(preset("headless"))).toBe(false);
  });

  it("says yes once the name or either mark is changed or taken away", () => {
    expect(hasOwnBrand({ name: "Acme", logo })).toBe(true);
    expect(hasOwnBrand({ name, logo: { ...logo, symbol: "/brand/acme.svg" } })).toBe(true);
    expect(hasOwnBrand({ name, logo: { ...logo, wordmark: "https://acme.example/logo.svg" } })).toBe(true);
    expect(hasOwnBrand({ name })).toBe(true);
  });
});
