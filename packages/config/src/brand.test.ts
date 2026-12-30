import { readFileSync } from "node:fs";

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

describe("the marks every instance starts with", () => {
  const file = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");

  it.each([
    ["livepeer-symbol.svg", "livepeer-icon-black.svg", ["apps/web/public/brand", "apps/studio/public/studio/brand", "packages/identity/public"]],
    ["livepeer-wordmark.svg", "livepeer-wordmark-black.svg", ["apps/web/public/brand", "apps/studio/public/studio/brand"]],
    ["livepeer-tab-icon.svg", "livepeer-tab-icon.svg", ["apps/web/public/brand", "apps/studio/public/studio/brand"]],
  ])("serves the logo in the brand folder as %s", (served, drawn, folders) => {
    for (const folder of folders) expect(file(`${folder}/${served}`), folder).toBe(file(`brand/logo/${drawn}`));
  });
});
