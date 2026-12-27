import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { emptyDatabase, everythingKept, rowsOf, testDatabase, useTestDatabase } from "../data/testing";
import { PAUSE_MINUTES, pausedChangesOver } from "./paused-changes";

useTestDatabase();
beforeEach(emptyDatabase);

const START = Date.parse("2026-12-06T12:00:00Z");
const MINUTE = 60_000;

function setUp() {
  const clock = { now: START };
  return { clock, paused: pausedChangesOver(testDatabase(), "a-secret-for-the-paused-change-tests-01", () => clock.now) };
}
const asked = { sessionId: "web_old", userId: "usr_demo_sam", name: "topUpUser", args: ["usr_demo_priya", 50, "ref_1"], page: "/console/customers/usr_demo_priya?tab=credit" };
const confirmed = { from: "web_old", to: "web_new", userId: "usr_demo_sam", authenticatedAt: START / 1000 + 20 };

describe("a change paused for a confirmation", () => {
  it("is kept as it was asked, sealed, and shown to nobody while it waits", async () => {
    const { paused } = setUp();
    await paused.pause(asked);
    expect(await paused.peek("web_old")).toEqual({ name: "topUpUser", args: asked.args, page: asked.page, state: "waiting", asked: expect.any(Number) });
    // Waiting is not confirmed: nothing carries it out.
    expect(await paused.take("web_old", "usr_demo_sam")).toBeNull();
    const kept = await everythingKept();
    expect(kept).not.toContain("usr_demo_priya");
    expect(kept).not.toContain("/console/customers");
  });

  it("moves to the new session when the same person signs in again, and is carried out once", async () => {
    const { paused } = setUp();
    await paused.pause(asked);
    await paused.signedIn(confirmed);
    expect(await paused.peek("web_old")).toBeNull();
    expect(await paused.peek("web_new")).toMatchObject({ state: "confirmed" });
    // Only its own person and session are handed it.
    expect(await paused.take("web_new", "usr_demo_adam")).toBeNull();
    expect(await paused.take("web_other", "usr_demo_sam")).toBeNull();
    expect(await paused.take("web_new", "usr_demo_sam")).toMatchObject({ name: "topUpUser", args: asked.args });
    expect(await paused.take("web_new", "usr_demo_sam")).toBeNull();
    expect(await rowsOf("paused_changes")).toEqual([]);
  });

  it("is forgotten when someone else signs in", async () => {
    const { paused } = setUp();
    await paused.pause(asked);
    await paused.signedIn({ ...confirmed, userId: "usr_demo_adam" });
    expect(await paused.peek("web_new")).toBeNull();
    expect(await rowsOf("paused_changes")).toEqual([]);
  });

  it("is not carried out when its person comes back late", async () => {
    const { clock, paused } = setUp();
    await paused.pause(asked);
    clock.now += PAUSE_MINUTES * MINUTE;
    await paused.signedIn(confirmed);
    expect(await paused.peek("web_new")).toMatchObject({ state: "late" });
    expect(await paused.take("web_new", "usr_demo_sam")).toBeNull();
  });

  it("is not carried out when a confirmed one is left for longer than it may wait", async () => {
    const { clock, paused } = setUp();
    await paused.pause(asked);
    await paused.signedIn(confirmed);
    clock.now += PAUSE_MINUTES * MINUTE;
    expect(await paused.peek("web_new")).toMatchObject({ state: "late" });
    expect(await paused.take("web_new", "usr_demo_sam")).toBeNull();
  });

  it("is not confirmed by a sign-in the provider made before the change was asked for", async () => {
    const { paused } = setUp();
    await paused.pause(asked);
    await paused.signedIn({ ...confirmed, authenticatedAt: START / 1000 - 3600 });
    expect(await paused.peek("web_new")).toMatchObject({ state: "cancelled" });
    expect(await paused.take("web_new", "usr_demo_sam")).toBeNull();
  });

  it("is confirmed by a provider that doesn't say when the person signed in, as the 8 hour rule takes it", async () => {
    const { paused } = setUp();
    await paused.pause(asked);
    await paused.signedIn({ ...confirmed, authenticatedAt: null });
    expect(await paused.peek("web_new")).toMatchObject({ state: "confirmed" });
  });

  it("says where to return when the sign-in comes back without one, and is then only a notice", async () => {
    const { clock, paused } = setUp();
    await paused.pause(asked);
    expect(await paused.cancel("web_old")).toBe(asked.page);
    expect(await paused.peek("web_old")).toMatchObject({ state: "cancelled" });
    expect(await paused.take("web_old", "usr_demo_sam")).toBeNull();
    // Nothing to cancel the second time, and the notice doesn't outlast its few minutes.
    expect(await paused.cancel("web_old")).toBeNull();
    clock.now += PAUSE_MINUTES * MINUTE;
    expect(await paused.peek("web_old")).toBeNull();
  });

  it("keeps one per session: a later change takes the place of an earlier one", async () => {
    const { paused } = setUp();
    await paused.pause(asked);
    await paused.pause({ ...asked, name: "revokeKey", args: ["key_1"] });
    expect(await rowsOf("paused_changes")).toHaveLength(1);
    expect(await paused.peek("web_old")).toMatchObject({ name: "revokeKey", args: ["key_1"] });
  });

  it("forgets a waiting one that nobody came back for, and one that is dropped", async () => {
    const { clock, paused } = setUp();
    await paused.pause(asked);
    await paused.pause({ ...asked, sessionId: "web_third" });
    await paused.drop("web_third");
    expect(await paused.peek("web_third")).toBeNull();
    clock.now += PAUSE_MINUTES * MINUTE;
    expect(await paused.peek("web_old")).toBeNull();
    expect(await rowsOf("paused_changes")).toEqual([]);
  });
});
