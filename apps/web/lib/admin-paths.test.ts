import { grouped } from "../../../packages/operator-console/src/shell/admin-nav";
import type { InstanceConfig } from "@livepeer/config";
import { describe, expect, it } from "vitest";

import { adminNav, apiTabs } from "./admin-nav";
import { adminPageAt, mayOpenAdmin, movedTo } from "./admin-paths";
import { withPreview, type PreviewCase } from "./preview-cases";

const base = { name: "Test", surfaces: { app: true, console: true, api: true, mcp: true } } as InstanceConfig;
const as = (preview: PreviewCase) => withPreview(base, preview);
const nav = (preview: PreviewCase, runs: boolean) => adminNav(as(preview), runs).map(({ page }) => page);
const groups = (preview: PreviewCase) => Object.fromEntries(grouped(adminNav(as(preview), true)).map(({ group, items }) => [group, items.map(({ page }) => page)]));

describe("the admin's pages", () => {
  it("lists every page under the same groups on every instance, and leaves out selling where nothing is sold", () => {
    const same = { Network: ["models", "compute"], Instance: ["settings", "team", "keys", "system"], Build: ["api"] };
    expect(groups("owner")).toEqual({ ...same, Operate: ["home", "customers", "jobs"], Money: ["costs", "funding"] });
    expect(groups("owner-app")).toEqual({ ...same, Operate: ["home", "customers", "jobs", "reports"], Money: ["costs", "funding"] });
    expect(groups("merchant")).toEqual({ ...same, Operate: ["home", "customers", "jobs"], Money: ["pricing", "billing", "costs", "funding"] });
    expect(groups("merchant-app")).toEqual({ ...same, Operate: ["home", "customers", "workspaces", "jobs", "reports"], Money: ["pricing", "billing", "costs", "funding"] });
  });

  it("gives someone with no role the pages about themselves, and a customer nothing", () => {
    for (const preview of ["owner", "owner-app", "merchant"] as const) expect(nav(preview, false)).toEqual(["home", "jobs", "costs", "models", "keys", "api"]);
    expect(nav("merchant-app", false)).toEqual([]);
  });

  it("leaves the pages that are API code out of the API view with the API off", () => {
    expect(apiTabs(base).map(({ label }) => label)).toEqual(["Quick start", "Playground", "Examples"]);
    expect(apiTabs({ ...base, surfaces: { ...base.surfaces, api: false } }).map(({ label }) => label)).toEqual(["Quick start"]);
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
    for (const page of ["billing", "costs", "team", "keys", "system", "compute"]) expect(movedTo(`/operator/${page}`, as("merchant"))).toBe(`/admin/${page}`);
    expect(movedTo("/developers/keys", as("owner-app"))).toBe("/admin/keys");
    expect(movedTo("/developers/models/livepeer/x", as("owner-app"))).toBe("/admin/models/livepeer/x");
    expect(movedTo("/developers/playground", as("owner-app"))).toBe("/admin/api/playground");
    expect(movedTo("/settings/usage", as("owner-app"))).toBe("/admin/costs");
    expect(movedTo("/developers/keys", as("merchant-app"))).toBeNull();
  });
});
