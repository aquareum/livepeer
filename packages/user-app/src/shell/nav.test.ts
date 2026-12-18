import { describe, expect, it } from "vitest";

import { isActive, navItems } from "./nav";

const labels = (features: Parameters<typeof navItems>[0]) => navItems(features).map((item) => item.label);

describe("the app's sidebar", () => {
  it("ends with the API view where customers sign in, and leaves it to the console where the owner pays", () => {
    expect(labels({ app: true, characters: true, connect: true, developers: true, admin: false })).toEqual(["Chat", "Create", "Characters", "Library", "Connect", "API"]);
    expect(labels({ app: true, characters: true, connect: true, developers: true, admin: true })).toEqual(["Chat", "Create", "Characters", "Library", "Connect"]);
  });

  it("leaves out what the instance has switched off", () => {
    expect(labels({ app: true, characters: false, connect: false, developers: false, admin: false })).toEqual(["Chat", "Create", "Library"]);
  });

  it("is the API view and Usage where there is no app and the admin isn't theirs", () => {
    expect(labels({ app: false, characters: true, connect: true, developers: true, admin: false })).toEqual(["Connect", "API", "Usage"]);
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
