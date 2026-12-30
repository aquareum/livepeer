import { describe, expect, it } from "vitest";

import { afterLeavingTeam, guestsMayLook, homePath, surfacePathServed } from "./surfaces";

const all = { app: true, console: true, api: true, mcp: true };
const headless = { app: false, console: true, api: true, mcp: true };
const apiOnly = { app: false, console: false, api: true, mcp: true };

describe("surfaces", () => {
  it("serves everything with every surface on", () => {
    for (const path of ["/studio", "/studio/create", "/sign-in", "/auth/start", "/console", "/console/customers", "/api/v1/offerings", "/api/mcp", "/api/health"]) {
      expect(surfacePathServed(path, all)).toBe(true);
    }
  });

  it("lets operators sign in to the console when there is no app", () => {
    expect(surfacePathServed("/sign-in", headless)).toBe(true);
    expect(surfacePathServed("/auth/callback", headless)).toBe(true);
    expect(surfacePathServed("/console", headless)).toBe(true);
    expect(surfacePathServed("/studio/create", headless)).toBe(false);
  });

  // The table in docs/developer-only-instance.md, section 4, one case a cell.
  const columns = {
    "the app, with the API or MCP": all,
    "the app, API and MCP off": { app: true, console: true, api: false, mcp: false },
    "no app, with the API or MCP": headless,
    "no app, API and MCP off": { app: false, console: true, api: false, mcp: false },
  };
  it.each([
    ["/studio", [true, true, false, false]],
    ["/studio/chat/cnv_1", [true, true, false, false]],
    ["/studio/create", [true, true, false, false]],
    ["/studio/create/video", [true, true, false, false]],
    ["/studio/characters", [true, true, false, false]],
    ["/studio/characters/mira", [true, true, false, false]],
    ["/studio/library", [true, true, false, false]],
    ["/studio/settings/plan", [true, true, false, false]],
    ["/studio/connect", [true, false, true, false]],
    ["/connect/approve", [true, true, true, false]],
    ["/skill.md", [true, false, true, false]],
    ["/.well-known/oauth-protected-resource/api/mcp", [true, true, true, false]],
    ["/api/fal/fal-ai/flux/schnell", [true, false, true, false]],
    ["/api/oauth/token", [true, true, true, false]],
    ["/developers", [true, false, true, false]],
    ["/developers/models/livepeer/text-to-video", [true, false, true, false]],
    ["/developers/playground", [true, false, true, false]],
    ["/settings", [true, true, true, false]],
    ["/settings/usage", [true, true, true, false]],
    ["/settings/plan", [true, true, true, false]],
    ["/join/wsp_token", [true, true, true, false]],
    ["/sign-in", [true, true, true, true]],
    ["/auth/start", [true, true, true, true]],
    ["/auth/callback", [true, true, true, true]],
    ["/console", [true, true, true, true]],
    ["/join/operator/opi_abc", [true, true, true, true]],
    ["/setup", [true, true, true, true]],
    ["/setup.md", [true, true, true, true]],
    ["/setup-by-hand", [true, true, true, true]],
    ["/buy-eth", [true, true, true, true]],
  ] as const)("serves %s by the groups its page belongs to", (path, expected) => {
    expect(Object.values(columns).map((surfaces) => surfacePathServed(path, surfaces))).toEqual([...expected]);
  });

  it("serves the developer pages with only the MCP server on, app or no app", () => {
    for (const app of [true, false]) {
      const mcpOnly = { app, console: true, api: false, mcp: true };
      for (const page of ["/developers", "/developers/playground", "/developers/models"]) expect(surfacePathServed(page, mcpOnly)).toBe(true);
    }
  });

  it("serves sign-in and the account's pages with no app and no console, while the API is on", () => {
    expect(surfacePathServed("/sign-in", apiOnly)).toBe(true);
    expect(surfacePathServed("/auth/callback", apiOnly)).toBe(true);
    expect(surfacePathServed("/developers/playground", apiOnly)).toBe(true);
    expect(surfacePathServed("/settings/usage", apiOnly)).toBe(true);
    expect(surfacePathServed("/console", apiOnly)).toBe(false);
    expect(surfacePathServed("/studio/create", apiOnly)).toBe(false);
  });

  it("sends someone with nowhere to go to the app, or with no app to the console or the developer console by who they are", () => {
    const consoleOnly = { app: false, console: true, api: false, mcp: false };
    const nothing = { app: false, console: false, api: false, mcp: false };
    const where = (surfaces: Parameters<typeof homePath>[0]["surfaces"], mode: "owner" | "merchant" = "owner") => (["operator", "user", null] as const).map((role) => homePath({ surfaces, payments: { mode } }, role));
    expect(where(all)).toEqual(["/studio", "/studio", "/studio"]);
    expect(where(headless)).toEqual(["/console", "/console", "/console"]);
    expect(where(consoleOnly)).toEqual(["/console", "/console", "/console"]);
    expect(where(apiOnly)).toEqual(["/developers", "/developers", "/developers"]);
    expect(where(nothing)).toEqual(["/", "/", "/"]);
  });

  it("sends someone who leaves the team to what they can still open, or nowhere when the console was all there was", () => {
    expect(afterLeavingTeam({ surfaces: all, payments: { mode: "merchant" } })).toBe("/studio");
    // With no app, whoever signs in has their own pages in the admin still.
    expect(afterLeavingTeam({ surfaces: headless, payments: { mode: "owner" } })).toBe("/console");
    expect(afterLeavingTeam({ surfaces: { app: false, console: false, api: false, mcp: false }, payments: { mode: "owner" } })).toBeNull();
  });

  it("lets guests look around with the app, and with no app only while anyone can make an account", () => {
    expect([guestsMayLook(all, "open"), guestsMayLook(all, "invite"), guestsMayLook(all, "closed"), guestsMayLook(all, undefined)]).toEqual([true, true, true, true]);
    expect([guestsMayLook(headless, "open"), guestsMayLook(headless, "invite"), guestsMayLook(headless, "closed"), guestsMayLook(headless, undefined)]).toEqual([true, false, false, true]);
  });

  it("opens an invitation to the team wherever there is a console to join, app or no app", () => {
    expect(surfacePathServed("/join/operator/opi_abc", headless)).toBe(true);
    expect(surfacePathServed("/join/operator/opi_abc", all)).toBe(true);
    expect(surfacePathServed("/join/operator/opi_abc", apiOnly)).toBe(false);
    // A workspace's invitation is the account's, so it follows the app or the developer console.
    expect(surfacePathServed("/join/wsp_token", { ...headless, api: false, mcp: false })).toBe(false);
    // The page where the first owner claims the instance belongs to the console too.
    expect(surfacePathServed("/setup", headless)).toBe(true);
    expect(surfacePathServed("/setup", apiOnly)).toBe(false);
  });

  it("opens an invitation for a new person wherever there is something to sign in to", () => {
    expect(surfacePathServed("/invite/ivt_abc", all)).toBe(true);
    expect(surfacePathServed("/invite/ivt_abc", headless)).toBe(true);
    expect(surfacePathServed("/invite/ivt_abc", { ...apiOnly, app: true })).toBe(true);
    expect(surfacePathServed("/invite/ivt_abc", apiOnly)).toBe(true);
    expect(surfacePathServed("/invite/ivt_abc", { ...apiOnly, api: false, mcp: false })).toBe(false);
  });

  it("serves nothing to open in a browser when every surface but the phones' is off", () => {
    const nothing = { app: false, console: false, api: false, mcp: false };
    expect(surfacePathServed("/sign-in", nothing)).toBe(false);
    expect(surfacePathServed("/console", nothing)).toBe(false);
    expect(surfacePathServed("/developers", nothing)).toBe(false);
    expect(surfacePathServed("/settings", nothing)).toBe(false);
    expect(surfacePathServed("/api/v1/offerings", nothing)).toBe(false);
    expect(surfacePathServed("/api/health", nothing)).toBe(true);
    expect(surfacePathServed("/api/v1/offerings", apiOnly)).toBe(true);
  });

  it("serves the console on phones its sign-in and API with only that surface on", () => {
    const consoleOnPhones = { app: false, console: false, api: false, mcp: false, mobileConsole: true };
    expect(surfacePathServed("/auth/start", consoleOnPhones)).toBe(true);
    expect(surfacePathServed("/auth/callback", consoleOnPhones)).toBe(true);
    expect(surfacePathServed("/api/v1/operator/status", consoleOnPhones)).toBe(true);
    expect(surfacePathServed("/console", consoleOnPhones)).toBe(false);
    expect(surfacePathServed("/sign-in", consoleOnPhones)).toBe(false);
  });

  it("serves the apps their sign-in and API with only the mobile surface on", () => {
    const mobileOnly = { app: false, console: false, api: false, mcp: false, mobile: true };
    expect(surfacePathServed("/auth/start", mobileOnly)).toBe(true);
    expect(surfacePathServed("/auth/callback", mobileOnly)).toBe(true);
    expect(surfacePathServed("/api/v1/me", mobileOnly)).toBe(true);
    expect(surfacePathServed("/sign-in", mobileOnly)).toBe(false);
    expect(surfacePathServed("/api/mcp", mobileOnly)).toBe(false);
    expect(surfacePathServed("/api/v1/me", { ...apiOnly, api: false })).toBe(false);
  });
});
