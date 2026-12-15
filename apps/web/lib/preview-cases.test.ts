import { preset, modeOf, validateConfig } from "@livepeer/config";
import { describe, expect, it } from "vitest";

import { PREVIEW_CASES, isPreviewCase, withPreview } from "./preview-cases";

describe("the use cases a local server can show", () => {
  it.each(PREVIEW_CASES.map(({ id }) => id))("%s is a config an instance could really run", (id) => {
    for (const base of [preset("full"), preset("headless")]) {
      const config = withPreview(base, id);
      expect(() => validateConfig(config)).not.toThrow();
      expect([modeOf(config), config.surfaces.app]).toEqual([id.startsWith("owner") ? "owner" : "merchant", id.endsWith("-app")]);
    }
  });

  it("knows its own names and no other", () => {
    expect(isPreviewCase("owner-app")).toBe(true);
    expect(isPreviewCase("reseller")).toBe(false);
    expect(isPreviewCase(undefined)).toBe(false);
  });
});
