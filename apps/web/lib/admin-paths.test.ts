import { grouped, isCurrent } from "../../../packages/operator-console/src/shell/admin-nav";
import type { InstanceConfig } from "@livepeer/config";
import { describe, expect, it } from "vitest";

import { adminNav } from "./admin-nav";
import { adminPageAt, mayOpenAdmin, movedTo } from "./admin-paths";
import { withPreview, type PreviewCase } from "./preview-cases";

const base = { name: "Test", surfaces: { app: true, console: true, api: true, mcp: true } } as InstanceConfig;
const as = (preview: PreviewCase) => withPreview(base, preview);
const nav = (preview: PreviewCase, runs: boolean) => adminNav(as(preview), runs).map(({ page }) => page);
const groups = (preview: PreviewCase) => Object.fromEntries(grouped(adminNav(as(preview), true)).map(({ group, items }) => [group, items.map(({ page }) => page)]));

describe("the admin's pages", () => {
  it("lists every page under the same groups on every instance, and leaves out selling where nothing is sold", () => {
    const same = { Network: ["models", "compute"], Instance: ["settings", "team", "system"], Build: ["connect", "api", "playground"] };
    expect(groups("owner")).toEqual({ ...same, Operate: ["home", "jobs"], Money: ["costs", "funding"] });
    expect(groups("owner-app")).toEqual({ ...same, Operate: ["home", "jobs", "reports"], Money: ["costs", "funding"] });
    expect(groups("merchant")).toEqual({ ...same, Operate: ["home", "customers", "jobs"], Money: ["pricing", "billing", "costs", "funding"] });
    expect(groups("merchant-app")).toEqual({ ...same, Operate: ["home", "customers", "workspaces", "jobs", "reports"], Money: ["pricing", "billing", "costs", "funding"] });
  });

  it("keeps a customer's page under Costs where nothing is sold, and under Customers where it is", () => {
    const lit = (preview: PreviewCase) => adminNav(as(preview), true).filter((item) => isCurrent("/admin/customers/cus_1", item)).map(({ page }) => page);
    expect(["owner", "owner-app", "merchant", "merchant-app"].map((preview) => lit(preview as PreviewCase))).toEqual([["costs"], ["costs"], ["customers"], ["customers"]]);
    expect(mayOpenAdmin("/admin/customers/cus_1", as("owner"), true)).toBe(true);
    expect(mayOpenAdmin("/admin/customers/cus_1", as("owner"), false)).toBe(false);
  });

  it("gives someone with no role the pages about themselves, and a customer nothing", () => {
    for (const preview of ["owner", "owner-app", "merchant"] as const) expect(nav(preview, false)).toEqual(["home", "jobs", "connect", "api", "playground", "costs", "models"]);
    expect(nav("merchant-app", false)).toEqual([]);
  });

  it("keeps the playground where there is nothing to call from outside, and drops the API page", () => {
    const config = withPreview({ ...base, surfaces: { ...base.surfaces, api: false, mcp: false } }, "owner-app");
    const closed = { ...config, surfaces: { ...config.surfaces, api: false, mcp: false } };
    expect(adminNav(closed, true).map(({ page }) => page)).toContain("playground");
    expect(adminNav(closed, true).map(({ page }) => page)).not.toContain("api");
    expect(movedTo("/admin/keys", closed)).toBe("/admin/system");
  });

  it("knows a page by its address and what is under it, and nothing that isn't one", () => {
    expect(adminPageAt("/admin")).toBe("home");
    expect(adminPageAt("/admin/team/usr_1")).toBe("team");
    expect(adminPageAt("/admin/settings")).toBe("settings");
    expect(adminPageAt("/admin/settingsx")).toBeNull();
    expect(mayOpenAdmin("/admin/nothing", as("owner"), true)).toBe(false);
  });

  it("sends the old console's addresses, and the developer pages where they are in the admin, to where they are now", () => {
    expect(movedTo("/operator", as("owner"))).toBe("/admin");
    expect(movedTo("/operator/users/usr_1", as("merchant-app"))).toBe("/admin/customers/usr_1");
    expect(movedTo("/operator/capabilities", as("owner"))).toBe("/admin/models");
    expect(movedTo("/operator/grants", as("owner"))).toBe("/admin/funding");
    for (const page of ["billing", "costs", "team", "system", "compute"]) expect(movedTo(`/operator/${page}`, as("merchant"))).toBe(`/admin/${page}`);
    expect(movedTo("/operator/keys", as("merchant"))).toBe("/admin/api");
    for (const page of ["/developers/keys", "/developers/examples", "/developers", "/admin/keys"]) expect(movedTo(page, as("owner-app"))).toBe("/admin/api");
    expect(movedTo("/developers/models/livepeer/x", as("owner-app"))).toBe("/admin/models/livepeer/x");
    expect(movedTo("/developers/playground", as("owner-app"))).toBe("/admin/playground");
    expect(movedTo("/settings/usage", as("owner-app"))).toBe("/admin/costs");
    for (const page of ["/developers/keys", "/developers/examples"]) expect(movedTo(page, as("merchant-app"))).toBe("/developers");
    expect(movedTo("/developers/playground", as("merchant-app"))).toBeNull();
  });
});
