import { describe, expect, it } from "vitest";

import { tabIcons } from "./tab-icon";

describe("the icon on a browser's tab", () => {
  it("is Livepeer's own drawings where the mark is Livepeer's, from the same place", () => {
    const icons = tabIcons("https://acme.example/brand/livepeer-symbol.svg");
    expect(icons?.icon).toContainEqual({ url: "https://acme.example/brand/livepeer-tab-icon.svg", type: "image/svg+xml", sizes: "any" });
    expect(icons?.apple).toBe("https://acme.example/brand/livepeer-home-screen-icon.png");
  });

  it("is the instance's mark where it has its own", () => {
    expect(tabIcons("/brand/acme.svg")).toEqual({ icon: "/brand/acme.svg" });
  });

  it("is left out with no mark, or one kept inside the config", () => {
    expect(tabIcons(undefined)).toBeUndefined();
    expect(tabIcons(null)).toBeUndefined();
    expect(tabIcons("data:image/svg+xml;base64,PHN2Zy8+")).toBeUndefined();
  });
});
