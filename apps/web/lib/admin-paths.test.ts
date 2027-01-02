import { grouped, isCurrent, phoneBar, rowsOf } from "../../../packages/console/src/shell/admin-nav";
import type { InstanceConfig } from "@livepeer/config";
import { describe, expect, it } from "vitest";

import { adminNav } from "./admin-nav";
import { adminPageAt, mayOpenAdmin, movedTo, settingsPath } from "./admin-paths";
import { withPreview, type PreviewCase } from "./preview-cases";

const base = { name: "Test", surfaces: { app: true, console: true, api: true, mcp: true } } as InstanceConfig;
const as = (preview: PreviewCase) => withPreview(base, preview);
const nav = (preview: PreviewCase, runs: boolean) => adminNav(as(preview), runs).map(({ page }) => page);
const groups = (preview: PreviewCase) => Object.fromEntries(grouped(adminNav(as(preview), true)).map(({ group, items }) => [group, items.map(({ page }) => page)]));

describe("the admin's pages", () => {
  it("lists every page under the same groups on every instance, and leaves out selling where nothing is sold", () => {
    const same = { Network: ["models", "compute"], Instance: ["settings", "team", "activity", "alerts", "system"], Build: ["connect", "api", "playground"] };
    expect(groups("owner")).toEqual({ ...same, Main: ["home", "chat", "jobs", "reports"], Money: ["costs", "funding", "statements"] });
    expect(groups("owner-app")).toEqual({ ...same, Main: ["home", "chat", "jobs", "reports"], Money: ["costs", "funding", "statements"] });
    expect(groups("merchant")).toEqual({ ...same, Main: ["home", "chat", "customers", "jobs", "reports"], Money: ["pricing", "billing", "costs", "funding", "statements"] });
    expect(groups("merchant-app")).toEqual({ ...same, Main: ["home", "chat", "customers", "jobs", "reports"], Money: ["pricing", "billing", "costs", "funding", "statements"] });
  });

  it("writes a heading above every group but the first", () => {
    expect(grouped(adminNav(as("merchant-app"), true)).filter(({ headed }) => !headed).map(({ group }) => group)).toEqual(["Main"]);
  });

  it("gives the first and last groups the width of a phone's list, and pairs those between", () => {
    const rows = (preview: PreviewCase, runs: boolean) => rowsOf(grouped(adminNav(as(preview), runs))).map(({ group: { group }, wide }) => (wide ? group.toUpperCase() : group));
    for (const preview of ["owner", "merchant-app"] as const) expect(rows(preview, true)).toEqual(["MAIN", "Build", "Money", "NETWORK", "INSTANCE"]);
    expect(rows("owner", false)).toEqual(["MAIN", "Build", "Money", "NETWORK"]);
    expect(rowsOf([])).toEqual([]);
  });

  it("keeps a customer's page under Costs where nothing is sold, and under Customers where it is", () => {
    const lit = (preview: PreviewCase) => adminNav(as(preview), true).filter((item) => isCurrent("/console/customers/cus_1", item)).map(({ page }) => page);
    expect(["owner", "owner-app", "merchant", "merchant-app"].map((preview) => lit(preview as PreviewCase))).toEqual([["costs"], ["costs"], ["customers"], ["customers"]]);
    // Customers are people, and every workspace is on Workspaces, just above them.
    const nav = adminNav(as("merchant-app"), true, true);
    const at = (path: string) => nav.filter((item) => isCurrent(path, item)).map(({ page }) => page);
    expect(at("/console/customers/usr_1")).toEqual(["customers"]);
    expect(at("/console/workspaces/wsp_2")).toEqual(["workspaces"]);
    expect(grouped(nav).find(({ group }) => group === "Main")?.items.map(({ page }) => page)).toEqual(["home", "chat", "workspaces", "customers", "jobs", "reports"]);
    expect(mayOpenAdmin("/console/customers/cus_1", as("owner"), true)).toBe(true);
    expect(mayOpenAdmin("/console/customers/cus_1", as("owner"), false)).toBe(false);
  });

  it("gives someone with no role the pages about themselves, and a customer nothing", () => {
    for (const preview of ["owner", "owner-app", "merchant"] as const) expect(nav(preview, false)).toEqual(["home", "jobs", "connect", "api", "playground", "costs", "models"]);
    expect(nav("merchant-app", false)).toEqual([]);
  });

  it("keeps the pages looked at most in a phone's bar, and the rest behind Menu", () => {
    const bar = (preview: PreviewCase, runs: boolean) => {
      const { near, menu } = phoneBar(adminNav(as(preview), runs));
      return [...near.map(({ page }) => page), ...(menu ? ["menu"] : [])];
    };
    for (const preview of ["owner", "merchant-app"] as const) expect(bar(preview, true)).toEqual(["home", "chat", "jobs", "menu"]);
    // Someone with no role has no reports to decide.
    expect(bar("owner", false)).toEqual(["home", "jobs", "connect", "menu"]);
    const four = adminNav(as("owner"), true).slice(2, 6);
    expect(phoneBar(four)).toEqual({ near: four, menu: false });
  });

  it("keeps the playground where there is nothing to call from outside, and drops the API page", () => {
    const config = withPreview({ ...base, surfaces: { ...base.surfaces, api: false, mcp: false } }, "owner-app");
    const closed = { ...config, surfaces: { ...config.surfaces, api: false, mcp: false } };
    expect(adminNav(closed, true).map(({ page }) => page)).toContain("playground");
    expect(adminNav(closed, true).map(({ page }) => page)).not.toContain("api");
    expect(movedTo("/admin/keys", closed)).toBe("/console/system");
  });

  it("knows a page by its address and what is under it, and nothing that isn't one", () => {
    expect(adminPageAt("/console")).toBe("home");
    expect(adminPageAt("/console/team/usr_1")).toBe("team");
    expect(adminPageAt("/console/settings")).toBe("settings");
    expect(adminPageAt("/console/settingsx")).toBeNull();
    expect(mayOpenAdmin("/console/nothing", as("owner"), true)).toBe(false);
  });

  it("sends the old console's addresses, and the developer pages where they are in the admin, to where they are now", () => {
    expect(movedTo("/operator", as("owner"))).toBe("/console");
    expect(movedTo("/operator/users/usr_1", as("merchant-app"))).toBe("/console/customers/usr_1");
    expect(movedTo("/operator/capabilities", as("owner"))).toBe("/console/models");
    expect(movedTo("/operator/grants", as("owner"))).toBe("/console/funding");
    for (const page of ["billing", "costs", "team", "system", "compute"]) expect(movedTo(`/operator/${page}`, as("merchant"))).toBe(`/console/${page}`);
    expect(movedTo("/operator/keys", as("merchant"))).toBe("/console/api");
    for (const page of ["/developers/keys", "/developers/examples", "/developers", "/admin/keys"]) expect(movedTo(page, as("owner-app"))).toBe("/console/api");
    expect(movedTo("/developers/models/livepeer/x", as("owner-app"))).toBe("/console/models/livepeer/x");
    expect(movedTo("/developers/playground", as("owner-app"))).toBe("/console/playground");
    expect(movedTo("/settings/usage", as("owner-app"))).toBe("/console/costs");
    expect(movedTo("/console/account/devices", as("owner"))).toBe("/console/account/security");
    expect(movedTo("/console/account/security", as("owner"))).toBeNull();
    for (const page of ["/developers/keys", "/developers/examples"]) expect(movedTo(page, as("merchant-app"))).toBe("/developers");
    expect(movedTo("/developers/playground", as("merchant-app"))).toBeNull();
  });

  it("sends Studio's old addresses to the same pages under /studio, where the instance has it", () => {
    for (const page of ["/chat/cnv_1", "/characters", "/characters/mira/edit", "/library"]) expect(movedTo(page, as("owner-app"))).toBe(`/studio${page}`);
    for (const medium of ["video", "image", "audio", "live"]) expect(movedTo(`/studio/${medium}`, as("merchant-app"))).toBe(`/studio/create/${medium}`);
    // Where they are now is where they stay, and a page that only looks like one is left alone.
    for (const page of ["/studio", "/studio/create/image", "/studio/library", "/studio/characters/live", "/library-of-things", "/studios"]) expect(movedTo(page, as("owner-app"))).toBeNull();
    for (const page of ["/library", "/studio/image"]) expect(movedTo(page, as("owner"))).toBeNull();
  });

  it("keeps Connect in Studio, or in the console where there is no Studio", () => {
    for (const mode of ["owner-app", "merchant-app"] as const) {
      expect(movedTo("/connect", as(mode))).toBe("/studio/connect");
      expect(movedTo("/studio/connect", as(mode))).toBeNull();
    }
    for (const mode of ["owner", "merchant"] as const) for (const page of ["/connect", "/studio/connect"]) expect(movedTo(page, as(mode))).toBe("/console/connect");
    // Where an agent sends the browser is a different page, and agents were told where it is.
    expect(movedTo("/connect/approve", as("owner-app"))).toBeNull();
  });

  it("keeps a developer portal's account pages at the top, where its customers have no other shell", () => {
    const portal: InstanceConfig = { ...base, surfaces: { ...base.surfaces, app: false }, auth: { provider: "mock", signUp: "open" } };
    for (const page of ["/settings", "/settings/usage"]) expect(movedTo(page, portal)).toBeNull();
    expect(settingsPath(portal)).toBe("/settings");
    expect((["owner", "merchant", "owner-app", "merchant-app"] as const).map((mode) => settingsPath(as(mode)))).toEqual(["/console/account", "/console/account", "/studio/settings", "/studio/settings"]);
  });

  it("has a person's own account in the console for whoever has any of it, and nowhere else with no Studio", () => {
    for (const mode of ["owner", "owner-app", "merchant"] as const) expect(mayOpenAdmin("/console/account/plan", as(mode), false)).toBe(true);
    expect([true, false].map((runs) => mayOpenAdmin("/console/account", as("merchant-app"), runs))).toEqual([true, false]);
    for (const mode of ["owner", "merchant"] as const) for (const old of ["/settings", "/studio/settings"]) expect(movedTo(`${old}/privacy`, as(mode))).toBe("/console/account/privacy");
    for (const mode of ["owner-app", "merchant-app"] as const) {
      expect(movedTo("/settings", as(mode))).toBe("/studio/settings");
      for (const page of ["/studio/settings", "/console/account"]) expect(movedTo(page, as(mode))).toBeNull();
    }
    // What a person used is Costs where that is theirs, and a page of their account where it is the team's.
    for (const page of ["/studio/settings/usage", "/console/account/usage"]) {
      expect(movedTo(page, as("owner-app"))).toBe("/console/costs");
      expect(movedTo(page, as("merchant-app"))).toBeNull();
    }
  });

  it("sends the console's addresses before 18 December 2026 to the same page under /console", () => {
    expect(movedTo("/admin", as("owner"))).toBe("/console");
    expect(movedTo("/admin/customers/usr_1", as("merchant-app"))).toBe("/console/customers/usr_1");
    expect(movedTo("/admin/funding/left", as("owner"))).toBe("/console/funding/left");
    expect(movedTo("/admin/users", as("owner"))).toBe("/console/users");
    expect(movedTo("/administrator", as("owner"))).toBeNull();
    expect(movedTo("/console/costs", as("owner"))).toBeNull();
    expect(movedTo("/admin", { ...base, surfaces: { ...base.surfaces, console: false } })).toBeNull();
  });
});
