import { describe, expect, it } from "vitest";

import { settingsTabs } from "./settings-tabs";

const labels = (options: { workspace: boolean; app?: boolean }) => settingsTabs({ app: true, ...options }).map((tab) => tab.label);

describe("settingsTabs", () => {
  it("ends with where the account is signed in", () => {
    expect(labels({ workspace: false })).toEqual(["Profile", "General", "Privacy", "Memory", "Plan and credits", "Usage", "Devices"]);
  });

  it("puts a workspace's own tab before its plan and usage", () => {
    expect(labels({ workspace: true })).toEqual(["Profile", "General", "Privacy", "Memory", "Workspace", "Plan and credits", "Usage", "Devices"]);
  });

  it("has no Memory tab where there is no app, and so no agent to remember", () => {
    expect(labels({ workspace: false, app: false })).toEqual(["Profile", "General", "Privacy", "Plan and credits", "Usage", "Devices"]);
  });
});
