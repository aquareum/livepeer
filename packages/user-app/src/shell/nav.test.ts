import { describe, expect, it } from "vitest";

import { isActive, navItems } from "./nav";

const ALL_TABS = ["/developers", "/developers/keys", "/developers/models", "/developers/playground", "/developers/examples"];
const hrefs = (items: ReturnType<typeof navItems>) => items.map((item) => item.href);

describe("the sidebar's items", () => {
  it("are the app's, with Developers as one item, where there is a user app", () => {
    expect(hrefs(navItems({ app: true, characters: true, developers: true }, ALL_TABS))).toEqual(["/", "/studio", "/characters", "/library", "/developers"]);
    expect(hrefs(navItems({ app: true, characters: false, developers: false }, []))).toEqual(["/", "/studio", "/library"]);
  });

  it("are the developer console's own pages and Usage where there is no app", () => {
    const items = navItems({ app: false, characters: true, developers: true }, ALL_TABS);
    expect(items.map((item) => item.label)).toEqual(["Overview", "Keys", "Models", "Playground", "Examples", "Usage"]);
    expect(hrefs(items).at(-1)).toBe("/settings/usage");
    // The phone's tab bar holds the first four; the rest are reached from the account menu.
    expect(items.filter((item) => item.primary).map((item) => item.label)).toEqual(["Overview", "Keys", "Models", "Playground"]);
  });

  it("leave out the playground and the examples with only the MCP server on", () => {
    expect(navItems({ app: false, characters: false, developers: true }, ALL_TABS.slice(0, 3)).map((item) => item.label)).toEqual(["Overview", "Keys", "Models", "Usage"]);
  });
});

describe("which item a page belongs to", () => {
  it("is Developers for every developer page inside the app", () => {
    expect(isActive("/developers/keys", "/developers")).toBe(true);
    expect(isActive("/chat/cnv_1", "/")).toBe(true);
    expect(isActive("/studio/video", "/studio")).toBe(true);
    expect(isActive("/studio", "/")).toBe(false);
  });

  it("is the page's own item with no app, where the Overview is one page among the others", () => {
    expect(isActive("/developers", "/developers", false)).toBe(true);
    expect(isActive("/developers/keys", "/developers", false)).toBe(false);
    expect(isActive("/developers/models/livepeer/text-to-video", "/developers/models", false)).toBe(true);
    expect(isActive("/settings/usage", "/settings/usage", false)).toBe(true);
    expect(isActive("/settings/plan", "/settings/usage", false)).toBe(false);
  });
});
