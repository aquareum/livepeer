import { describe, expect, it } from "vitest";

import { settingsTabs } from "./settings-tabs";

const labels = (options: { workspace: boolean; balance?: boolean; app?: boolean; ownerPays?: boolean; usage?: boolean; security?: boolean; gateway?: boolean }) => settingsTabs({ app: true, balance: true, ownerPays: false, usage: true, security: false, gateway: false, ...options }).map((tab) => tab.label);

describe("settingsTabs", () => {
  it("ends with where the account is signed in", () => {
    expect(labels({ workspace: false })).toEqual(["Profile", "General", "Privacy", "Memory", "Plan and credits", "Usage", "Devices"]);
  });

  it("puts who is in a workspace before its plan and usage", () => {
    expect(labels({ workspace: true })).toEqual(["Profile", "General", "Privacy", "Memory", "People", "Plan and credits", "Usage", "Devices"]);
  });

  it("leaves a member what they used, and not the money", () => {
    expect(labels({ workspace: true, balance: false })).toEqual(["Profile", "General", "Privacy", "Memory", "People", "Usage", "Devices"]);
  });

  it("has a budget and nothing to buy where the owner pays, with usage left to the admin", () => {
    expect(labels({ workspace: false, ownerPays: true, usage: false })).toEqual(["Profile", "General", "Privacy", "Memory", "Budget", "Devices"]);
  });

  it("has Security in place of Devices outside Studio", () => {
    expect(labels({ workspace: false, security: true }).at(-1)).toBe("Security");
  });

  it("ends with the gateway where people choose theirs", () => {
    expect(labels({ workspace: false, gateway: true }).slice(-2)).toEqual(["Devices", "Gateway"]);
  });

  it("has no Memory tab where there is no app, and so no agent to remember", () => {
    expect(labels({ workspace: false, app: false })).toEqual(["Profile", "General", "Privacy", "Plan and credits", "Usage", "Devices"]);
  });
});
