import { describe, expect, it } from "vitest";

import { accountHref } from "./account-base";

describe("an account page's address in each shell", () => {
  it("stays in the shell it was opened from", () => {
    expect(accountHref("/settings", "/settings")).toBe("/settings");
    expect(accountHref("/settings/plan", "/settings")).toBe("/settings/plan");
    expect(accountHref("/settings/plan", "/studio/settings")).toBe("/studio/settings/plan");
    expect(accountHref("/settings", "/console/account")).toBe("/console/account");
    expect(accountHref("/settings/plan", "/console/account")).toBe("/console/account/plan");
  });
});
