import { describe, expect, it } from "vitest";

import { settingsTabs } from "./settings-tabs";

const labels = (options: { workspace: boolean }) => settingsTabs(options).map((tab) => tab.label);

describe("settingsTabs", () => {
  it("ends with where the account is signed in", () => {
    expect(labels({ workspace: false })).toEqual(["Profile", "General", "Privacy", "Plan and credits", "Usage", "Devices"]);
  });

  it("puts a workspace's own tab before its plan and usage", () => {
    expect(labels({ workspace: true })).toEqual(["Profile", "General", "Privacy", "Workspace", "Plan and credits", "Usage", "Devices"]);
  });
});
