import { describe, expect, it } from "vitest";

import { adminOpenToAll, adminPages, isRetiredPortal, mayOpenAdminPage, modeOf, preset, pricingOf, validateConfig, type InstanceConfig } from "./index";

const make = (app: boolean, signUp: "open" | "invite" | "closed", mode?: "owner" | "merchant"): InstanceConfig => ({
  name: "Test", surfaces: { app, console: true, api: true, mcp: true }, auth: { signUp }, payments: mode ? { mode } : {}, content: { characters: true },
});

describe("the mode", () => {
  it("comes from the app where a config names none, and a retired portal keeps selling", () => {
    expect(modeOf(make(true, "open"))).toBe("merchant");
    expect(modeOf(make(false, "closed"))).toBe("owner");
    expect(modeOf(make(false, "open"))).toBe("merchant");
    expect(isRetiredPortal(make(false, "open"))).toBe(true);
    expect(isRetiredPortal(make(true, "open"))).toBe(false);
  });

  it("is named by both presets", () => {
    expect(preset("full").payments?.mode).toBe("merchant");
    expect(preset("headless").payments?.mode).toBe("owner");
  });

  it("refuses open sign-up for an owner, and for anyone with the app off, but never a config with no mode", () => {
    expect(() => validateConfig(make(true, "open", "owner"))).toThrow(/spend your money/);
    expect(() => validateConfig(make(false, "open", "merchant"))).toThrow(/app off/);
    for (const fine of [make(true, "closed", "owner"), make(false, "invite", "owner"), make(false, "closed", "merchant"), make(true, "open", "merchant"), make(false, "open")]) {
      expect(() => validateConfig(fine)).not.toThrow();
    }
  });

  it("prices at cost for an owner, and by the config for a merchant", () => {
    const pricing = { creditsPerUsd: 100, markup: { default: 1.5, perApp: { "livepeer/a": 2 } } };
    expect(pricingOf({ ...make(false, "closed", "owner"), pricing })).toEqual({ creditsPerUsd: 100, default: 1, perApp: {} });
    expect(pricingOf({ ...make(false, "closed", "merchant"), pricing })).toEqual({ creditsPerUsd: 100, default: 1.5, perApp: { "livepeer/a": 2 } });
  });
});

describe("what a mode serves in the admin", () => {
  const common = ["home", "api", "usage", "jobs", "customers", "settings", "team", "billing", "system", "compute"];
  it.each([
    ["owner, app off", make(false, "closed", "owner"), []],
    ["owner, app on", make(true, "closed", "owner"), ["reports"]],
    ["merchant, app off", make(false, "closed", "merchant"), ["pricing", "finance", "payments"]],
    ["merchant, app on", make(true, "open", "merchant"), ["workspaces", "reports", "pricing", "finance", "payments"]],
  ])("%s", (_name, config, extra) => {
    expect([...adminPages(config)].sort()).toEqual([...common, ...extra].sort());
  });

  it("gives someone with no role Home, API, Usage and Jobs, and a customer nothing", () => {
    const theirs = (config: InstanceConfig) => adminPages(config).filter((page) => mayOpenAdminPage(page, config, false));
    for (const config of [make(false, "closed", "owner"), make(true, "closed", "owner"), make(false, "closed", "merchant")]) {
      expect(theirs(config)).toEqual(["home", "api", "usage", "jobs"]);
    }
    expect(adminOpenToAll(make(true, "open", "merchant"))).toBe(false);
    expect(theirs(make(true, "open", "merchant"))).toEqual([]);
  });

  it("has no API view with the API and the MCP server both off", () => {
    const off = { ...make(true, "open", "merchant"), surfaces: { app: true, console: true, api: false, mcp: false } };
    expect(adminPages(off)).not.toContain("api");
  });
});
