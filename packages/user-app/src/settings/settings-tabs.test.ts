import { describe, expect, it } from "vitest";

import { settingsTabs } from "./settings-tabs";

const labels = (options: { workspace: boolean; phones: boolean }) => settingsTabs(options).map((tab) => tab.label);

describe("settingsTabs", () => {
  it("lists the phones signed in only where the instance serves the app on phones", () => {
    expect(labels({ workspace: false, phones: true })).toEqual(["Profile", "General", "Privacy", "Plan and credits", "Usage", "Devices"]);
    expect(labels({ workspace: false, phones: false })).toEqual(["Profile", "General", "Privacy", "Plan and credits", "Usage"]);
  });

  it("puts a workspace's own tab before its plan and usage", () => {
    expect(labels({ workspace: true, phones: true })).toEqual(["Profile", "General", "Privacy", "Workspace", "Plan and credits", "Usage", "Devices"]);
    expect(labels({ workspace: true, phones: false })).toEqual(["Profile", "General", "Privacy", "Workspace", "Plan and credits", "Usage"]);
  });
});
