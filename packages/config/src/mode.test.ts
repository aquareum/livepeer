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
    expect(() => validateConfig(make(false, "open", "merchant"))).toThrow(/Studio off/);
    for (const fine of [make(true, "closed", "owner"), make(false, "invite", "owner"), make(false, "closed", "merchant"), make(true, "open", "merchant"), make(false, "open")]) {
      expect(() => validateConfig(fine)).not.toThrow();
    }
  });

  it("prices at cost for an owner, and by the config for a merchant", () => {
    const pricing = { creditsPerUsd: 100, markup: { default: 1.5, perApp: { "livepeer/a": 2 } } };
    expect(pricingOf({ ...make(false, "closed", "owner"), pricing })).toEqual({ creditsPerUsd: 100, default: 1, perApp: {}, inDollars: true, inCredits: false });
    expect(pricingOf({ ...make(false, "closed", "merchant"), pricing })).toEqual({ creditsPerUsd: 100, default: 1.5, perApp: { "livepeer/a": 2 }, inDollars: false, inCredits: false });
    // Credits are for customers, so an owner who pays is never shown them.
    const shown = { ...pricing, showCredits: true };
    expect(pricingOf({ ...make(false, "closed", "merchant"), pricing: shown }).inCredits).toBe(true);
    expect(pricingOf({ ...make(false, "closed", "owner"), pricing: shown }).inCredits).toBe(false);
  });
});

describe("what a mode serves in the admin", () => {
  const common = ["home", "chat", "customers", "jobs", "costs", "funding", "statements", "models", "compute", "settings", "team", "activity", "alerts", "playground", "system", "connect", "api", "reports"];
  it.each([
    ["owner, app off", make(false, "closed", "owner"), []],
    ["owner, app on", make(true, "closed", "owner"), []],
    ["merchant, app off", make(false, "closed", "merchant"), ["pricing", "billing"]],
    ["merchant, app on", make(true, "open", "merchant"), ["workspaces", "pricing", "billing"]],
  ])("%s", (_name, config, extra) => {
    expect([...adminPages(config)].sort()).toEqual([...common, ...extra].sort());
  });

  it("has Reports wherever something can be made: in Studio, over the API or by an agent, with characters or without", () => {
    const reports = (on: Partial<Record<"app" | "mobile" | "api" | "mcp", boolean>>, characters = true) => {
      const config = make(false, "closed", "owner");
      return adminPages({ ...config, surfaces: { ...config.surfaces, app: false, mobile: false, api: false, mcp: false, ...on }, content: { characters } }).includes("reports");
    };
    expect((["app", "mobile", "api", "mcp"] as const).map((surface) => reports({ [surface]: true }, false))).toEqual([true, true, true, true]);
    expect(reports({})).toBe(false);
  });

  it("gives someone with no role the pages about themselves and what they can call, and a customer nothing", () => {
    const theirs = (config: InstanceConfig) => adminPages(config).filter((page) => mayOpenAdminPage(page, config, false));
    for (const config of [make(false, "closed", "owner"), make(true, "closed", "owner"), make(false, "closed", "merchant")]) {
      expect(theirs(config)).toEqual(["home", "jobs", "connect", "api", "playground", "costs", "models"]);
    }
    expect(adminOpenToAll(make(true, "open", "merchant"))).toBe(false);
    expect(theirs(make(true, "open", "merchant"))).toEqual([]);
  });

  it("has no API page with the API and the MCP server both off, and gives only those who run it keys and models", () => {
    const off = { ...make(true, "open", "merchant"), surfaces: { app: true, console: true, api: false, mcp: false } };
    expect(adminPages(off)).not.toContain("api");
    expect(mayOpenAdminPage("models", off, true)).toBe(true);
    const owned = { ...off, auth: { signUp: "closed" as const }, payments: { mode: "owner" as const } };
    expect(adminPages(owned).filter((page) => mayOpenAdminPage(page, owned, false))).toEqual(["home", "jobs", "costs"]);
  });
});
