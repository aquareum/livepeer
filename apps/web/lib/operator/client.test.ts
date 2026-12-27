import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/** The browser's session, which the guard reads from a cookie. */
const browser = vi.hoisted(() => ({ session: null as Record<string, unknown> | null }));
vi.mock("../auth/session", async (original) => ({ ...(await original<typeof import("../auth/session")>()), getSession: async () => browser.session }));

import { CHANGE_HOURS, SIGN_IN_AGAIN } from "../auth/fresh";
import { emptyDatabase, useTestDatabase } from "../data/testing";
import { operators } from "../operators";
import { requireOperator } from "./client";

useTestDatabase();
beforeEach(emptyDatabase);

const hoursAgo = (hours: number) => Math.floor(Date.now() / 1000) - hours * 3600;
const sam = (signedInHoursAgo: number, extra: Record<string, unknown> = {}) => ({ id: "web_1", userId: "usr_demo_sam", name: "Sam Whitfield", email: "sam@example.test", role: "operator", operatorSource: "claim", authenticatedAt: hoursAgo(signedInHoursAgo), startedAt: hoursAgo(signedInHoursAgo), builderKey: null, expiresAt: hoursAgo(-24), ...extra });

describe("the console's guard", () => {
  it("lets an operator read however long ago they signed in, and asks for a recent sign-in before a change", async () => {
    browser.session = sam(CHANGE_HOURS * 3);
    await expect(requireOperator()).resolves.toMatchObject({ role: "owner" });
    await expect(requireOperator("adjust_account")).rejects.toThrow(SIGN_IN_AGAIN);

    browser.session = sam(1);
    await expect(requireOperator("adjust_account")).resolves.toMatchObject({ role: "owner" });
  });

  it("makes an everyday change with an old sign-in, and still asks when it can't be undone", async () => {
    browser.session = sam(CHANGE_HOURS * 3);
    await expect(requireOperator("switch_capability")).resolves.toMatchObject({ role: "owner" });
    await expect(requireOperator("resolve_report", { lasting: false })).resolves.toMatchObject({ role: "owner" });
    await expect(requireOperator("resolve_report", { lasting: true })).rejects.toThrow(SIGN_IN_AGAIN);
  });

  it("tells a viewer their role doesn't allow a change, not to sign in again for nothing", async () => {
    await operators().add({ userId: "usr_demo_sam", name: "Sam Whitfield", email: "sam@example.test" }, "viewer", "usr_demo_owner");
    browser.session = sam(CHANGE_HOURS * 3, { operatorSource: "grant" });
    await expect(requireOperator()).resolves.toMatchObject({ role: "viewer" });
    await expect(requireOperator("adjust_account")).rejects.not.toThrow(SIGN_IN_AGAIN);
  });

  it("refuses anyone who isn't an operator, signed in just now or not", async () => {
    browser.session = sam(0, { role: "user", operatorSource: undefined });
    await expect(requireOperator()).rejects.toThrow("Operator role required");
    browser.session = null;
    await expect(requireOperator("adjust_account")).rejects.toThrow("Operator role required");
  });
});
