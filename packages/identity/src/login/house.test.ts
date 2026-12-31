import { describe, expect, it } from "vitest";

import standard from "../../../config/presets/full.json" with { type: "json" };
import { isHouse } from "./house";

describe("whether the sign-in pages are Livepeer's own", () => {
  const symbol = `https://video.example.test${standard.logo.symbol}`;

  it("is so on an instance nobody has renamed", () => {
    expect(isHouse({ name: "livepeer", displayName: standard.name }, symbol)).toBe(true);
  });

  it("is not once the name or the mark is the owner's", () => {
    expect(isHouse({ name: "livepeer", displayName: "Acme" }, symbol)).toBe(false);
    expect(isHouse({ name: "livepeer", displayName: standard.name }, "https://cdn.example.test/mark.png")).toBe(false);
    expect(isHouse({ name: "livepeer", displayName: standard.name }, "")).toBe(false);
  });
});
