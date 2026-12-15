import { modeOf, pricingOf, validateConfig, type InstanceConfig } from "@livepeer/config";
import { describe, expect, it } from "vitest";

import { readSettings, settingsOf, withSettings } from "./instance-overrides";

const base = {
  name: "Acme",
  surfaces: { app: true, console: true, api: true, mcp: true },
  auth: { provider: "mock", signUp: "invite" },
  payments: { provider: "mock" },
  pricing: { markup: { default: 1.5 } },
} as InstanceConfig;

describe("who pays, as saved in Settings", () => {
  it("takes the markup off for an owner and puts it back for a merchant", () => {
    const owner = withSettings(base, { ...settingsOf(base), mode: "owner" });
    expect(modeOf(owner)).toBe("owner");
    expect(pricingOf(owner).default).toBe(1);
    expect(owner.payments?.provider).toBe("mock");
    const merchant = withSettings(owner, { ...settingsOf(owner), mode: "merchant" });
    expect(pricingOf(merchant).default).toBe(1.5);
  });

  it("keeps the config's own answer when nothing was saved, or what was saved makes no sense", () => {
    const { mode: _mode, ...older } = settingsOf(base);
    expect(readSettings(older, settingsOf(base)).mode).toBeNull();
    expect(readSettings({ ...older, mode: "reseller" }, settingsOf(base)).mode).toBeNull();
    expect(withSettings(base, settingsOf(base)).payments).toEqual(base.payments);
  });

  it("can't be an owner with sign-up open to anyone", () => {
    const settings = { ...settingsOf(base), mode: "owner" as const };
    expect(() => validateConfig(structuredClone(withSettings(base, { ...settings, signUp: "open" })))).toThrow();
    expect(() => validateConfig(structuredClone(withSettings(base, settings)))).not.toThrow();
  });
});
