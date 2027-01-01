import { describe, expect, it } from "vitest";

import { isActive, navItems } from "./nav";

const labels = (features: Parameters<typeof navItems>[0]) => navItems(features).map((item) => item.label);

describe("the app's sidebar", () => {
  it("ends with the API page, for customers and owners alike", () => {
    expect(labels({ app: true, characters: true, connect: true, developers: true })).toEqual(["Chat", "Create", "Characters", "Library", "Connect", "API"]);
  });

  it("leaves out what the instance has switched off", () => {
    expect(labels({ app: true, characters: false, connect: false, developers: false })).toEqual(["Chat", "Create", "Library"]);
  });

  it("opens the API page in Studio, and the instance's own where there is no Studio", () => {
    const at = (app: boolean) => navItems({ app, characters: true, connect: true, developers: true }).find(({ label }) => label === "API")?.href;
    expect([at(true), at(false)]).toEqual(["/studio/api", "/developers"]);
    expect(isActive("/developers/playground", "/studio/api")).toBe(true);
  });

  it("is the API view and Usage where there is no app", () => {
    expect(labels({ app: false, characters: true, connect: true, developers: true })).toEqual(["Connect", "API", "Usage"]);
  });
});

describe("which item a page belongs to", () => {
  it("is the section the page is under", () => {
    expect(isActive("/developers/keys", "/developers")).toBe(true);
    expect(isActive("/studio", "/studio")).toBe(true);
    expect(isActive("/studio/chat/cnv_1", "/studio")).toBe(true);
    expect(isActive("/studio/create/video", "/studio/create")).toBe(true);
    expect(isActive("/studio/create", "/studio")).toBe(false);
    expect(isActive("/settings/plan", "/settings/usage")).toBe(false);
  });
});
