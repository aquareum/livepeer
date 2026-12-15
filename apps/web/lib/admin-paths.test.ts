import type { InstanceConfig } from "@livepeer/config";
import { describe, expect, it } from "vitest";

import { adminNav, apiTabs, settingsTabs } from "./admin-nav";
import { adminPageAt, mayOpenAdmin, movedTo } from "./admin-paths";
import { withPreview, type PreviewCase } from "./preview-cases";

const base = { name: "Test", surfaces: { app: true, console: true, api: true, mcp: true } } as InstanceConfig;
const as = (preview: PreviewCase) => withPreview(base, preview);
const nav = (preview: PreviewCase, runs: boolean) => adminNav(as(preview), runs).map(({ page }) => page);
const tabs = (preview: PreviewCase) => settingsTabs(as(preview)).map(({ label }) => label);

describe("the admin's pages", () => {
  it("has the same sidebar on every instance, and adds selling where the instance sells", () => {
    expect(nav("owner", true)).toEqual(["home", "api", "usage", "jobs", "customers", "settings"]);
    expect(nav("owner-app", true)).toEqual(["home", "api", "usage", "jobs", "customers", "reports", "settings"]);
    expect(nav("merchant", true)).toEqual(["home", "api", "usage", "jobs", "customers", "pricing", "finance", "settings"]);
    expect(nav("merchant-app", true)).toEqual(["home", "api", "usage", "jobs", "customers", "workspaces", "reports", "pricing", "finance", "settings"]);
  });

  it("gives someone with no role the pages about themselves, and a customer nothing", () => {
    for (const preview of ["owner", "owner-app", "merchant"] as const) expect(nav(preview, false)).toEqual(["home", "api", "usage", "jobs"]);
    expect(nav("merchant-app", false)).toEqual([]);
  });

  it("has Payments in Settings only where money is taken", () => {
    expect(tabs("owner")).toEqual(["General", "Team", "Billing", "System"]);
    expect(tabs("merchant")).toEqual(["General", "Team", "Billing", "Payments", "System"]);
  });

  it("leaves the pages that are API code out of the API view with the API off", () => {
    expect(apiTabs(base).map(({ label }) => label)).toEqual(["Overview", "Keys", "Models and services", "Playground", "Examples"]);
    expect(apiTabs({ ...base, surfaces: { ...base.surfaces, api: false } }).map(({ label }) => label)).toEqual(["Overview", "Keys", "Models and services"]);
  });

  it("knows a page by the longest address that fits, and nothing that isn't one", () => {
    expect(adminPageAt("/admin")).toBe("home");
    expect(adminPageAt("/admin/settings/team/usr_1")).toBe("team");
    expect(adminPageAt("/admin/settings")).toBe("settings");
    expect(adminPageAt("/admin/settingsx")).toBeNull();
    expect(mayOpenAdmin("/admin/nothing", as("owner"), true)).toBe(false);
  });

  it("sends the old console's addresses, and the developer pages where they are in the admin, to where they are now", () => {
    expect(movedTo("/operator", as("owner"))).toBe("/admin");
    expect(movedTo("/operator/users/usr_1", as("merchant-app"))).toBe("/admin/customers/usr_1");
    expect(movedTo("/operator/costs", as("owner"))).toBe("/admin/usage");
    expect(movedTo("/operator/costs", as("merchant"))).toBe("/admin/finance");
    expect(movedTo("/developers/keys", as("owner-app"))).toBe("/admin/api/keys");
    expect(movedTo("/developers/keys", as("merchant-app"))).toBeNull();
  });
});
