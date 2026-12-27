import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/** The browser's session and the page it asked from, which the console reads from the request. */
const browser = vi.hoisted(() => ({ session: null as Record<string, unknown> | null, referer: "http://localhost/console/customers/usr_demo_priya?tab=credit" as string | null }));
vi.mock("../auth/session", async (original) => ({ ...(await original<typeof import("../auth/session")>()), getSession: async () => browser.session }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(browser.referer ? { referer: browser.referer } : {}) }));
/** Where the browser was sent, thrown as the framework's own redirect is. */
class Sent extends Error {
  readonly to: string;
  constructor(to: string) {
    super(`sent to ${to}`);
    this.to = to;
  }
}
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({ RedirectType: { replace: "replace" }, redirect: (to: string) => { throw new Sent(to); } }));

import { CHANGE_HOURS, SIGN_IN_AGAIN } from "../auth/fresh";
import { schema } from "@livepeer/db";

import { emptyDatabase, rowsOf, testDatabase, useTestDatabase } from "../data/testing";
import { operatorAudit } from "../operator-devices";
import { noteDetail } from "../operator-devices/recording";
import { operators } from "../operators";
import { change, finishPausedChange, pendingChange } from "./change";
import { requireOperator } from "./client";
import { PAUSE_MINUTES, pausedChanges } from "./paused-changes";

useTestDatabase();
beforeEach(async () => {
  await emptyDatabase();
  made.length = 0;
  browser.referer = "http://localhost/console/customers/usr_demo_priya?tab=credit";
  vi.stubEnv("SESSION_SECRET", "a-session-secret-for-the-change-tests-0001");
});

const hoursAgo = (hours: number) => Math.floor(Date.now() / 1000) - hours * 3600;
const sam = (id: string, signedInHoursAgo: number, extra: Record<string, unknown> = {}) => ({ id, userId: "usr_demo_sam", name: "Sam Whitfield", email: "sam@example.test", role: "operator", operatorSource: "claim", authenticatedAt: hoursAgo(signedInHoursAgo), startedAt: hoursAgo(signedInHoursAgo), builderKey: null, expiresAt: hoursAgo(-24), ...extra });
const OLD = CHANGE_HOURS * 3;

/** What the changes below did, in order. */
const made: string[] = [];
const addCredit = change("test_add_credit", { doing: "Adding credit", done: (_id: string, amount: number) => `$${amount.toFixed(2)} of credit added.` }, async (userId: string, amount: number): Promise<{ ok: true } | { ok: false; error: string }> => {
  try {
    await requireOperator("adjust_account");
    if (amount > 1000) return { ok: false, error: "The grant doesn't have that much left to give out. Nothing was added." };
    made.push(`added ${amount} to ${userId}`);
    return { ok: true };
  } catch (error) {
    // As several of the console's changes do: the refusal's words are the answer.
    return { ok: false, error: error instanceof Error ? error.message : "refused" };
  }
});
const refund = change("test_refund", { doing: "Refunding the payment", done: "Payment refunded.", again: (id: string) => ({ title: `Refund ${id}?`, body: "This can't be undone.", confirm: "Refund" }) }, async (id: string): Promise<{ id: string } | null> => {
  await requireOperator("adjust_account");
  made.push(`refunded ${id}`);
  return id === "pay_gone" ? null : { id };
});
const issueKey = change("test_issue_key", { doing: "Issuing the key", done: "Key issued.", shown: (result: { token: string }) => ({ title: "Copy the key now", description: "It's shown once.", value: result.token, kind: "secret" as const }) }, async (label: string): Promise<{ token: string }> => {
  await requireOperator("manage_keys");
  made.push(`issued ${label}`);
  return { token: "lpk_test_only" };
});
const breaks = change("test_breaks", { doing: "Saving", done: "Saved." }, async (): Promise<void> => {
  await requireOperator("change_settings");
  throw new Error("connect ECONNREFUSED 10.0.0.4:5432");
});

const notes = change("test_notes", { doing: "Saving", done: "Saved.", record: (id: string, _note: string | null) => `Saved ${id}.` }, async (_id: string, note: string | null): Promise<void> => {
  await requireOperator("change_settings");
  if (note) noteDetail(note);
});
const writesItsOwn = change("test_own_entry", { doing: "Saving", done: "Saved." }, async (): Promise<void> => {
  const { session } = await requireOperator("manage_team");
  await operatorAudit().write("change", { userId: session.userId, name: session.name, deviceId: null, deviceName: null }, { operation: "operator_create_invitation", target: "inv_1", detail: "member" });
});
/** The console's record, newest first, as who, what, to what and how it ended. */
const record = async () => (await operatorAudit().list(20)).map(({ user_name, operation, target, detail }) => [user_name, operation, target, detail]);

/** Presses a change with an old sign-in, and answers where the browser was sent. */
async function pressed(press: () => Promise<unknown>): Promise<string> {
  const sent = await press().then(() => null, (error: unknown) => error);
  expect(sent).toBeInstanceOf(Sent);
  return (sent as Sent).to;
}
/** The operator confirms at the provider and comes back with a new session. */
async function confirmAs(session: Record<string, unknown>, from = "web_old") {
  await pausedChanges().signedIn({ from, to: session.id as string, userId: session.userId as string, authenticatedAt: session.authenticatedAt as number });
  browser.session = session;
}

describe("a change in the console", () => {
  it("is simply made when the sign-in is recent", async () => {
    browser.session = sam("web_1", 1);
    expect(await addCredit("usr_demo_priya", 50)).toEqual({ ok: true });
    expect(made).toEqual(["added 50 to usr_demo_priya"]);
    expect(await rowsOf("paused_changes")).toEqual([]);
  });

  it("is refused with an old sign-in, kept as it was asked, and its operator sent to confirm", async () => {
    browser.session = sam("web_old", OLD);
    // The change swallows the refusal into its answer. The operator is sent all the same.
    expect(await pressed(() => addCredit("usr_demo_priya", 50))).toBe("/auth/start?fresh=1&next=%2Fconsole%2Fcustomers%2Fusr_demo_priya%3Ftab%3Dcredit");
    expect(made).toEqual([]);
    expect(await pausedChanges().peek("web_old")).toEqual({ name: "test_add_credit", args: ["usr_demo_priya", 50], page: "/console/customers/usr_demo_priya?tab=credit", state: "waiting", asked: expect.any(Number) });
    // Nothing of the change is in the address, and nothing is shown or carried out until they confirm.
    expect(await pendingChange({ id: "web_old", userId: "usr_demo_sam" })).toBeNull();
    expect(await finishPausedChange()).toBeNull();
  });

  it("is confirmed on the page it was asked from by someone with a passkey here, who is told what it is", async () => {
    const added = { id: "cred_1", userId: "usr_demo_sam", rpId: "localhost", publicKey: "AA", counter: 0, transports: [], label: "Safari on iPhone", createdAt: new Date() };
    await testDatabase().insert(schema.passkeys).values(added);
    browser.session = sam("web_old", OLD);
    expect(await pressed(() => addCredit("usr_demo_priya", 50))).toBe("/console/customers/usr_demo_priya?tab=credit");
    expect(made).toEqual([]);
    const pending = await pendingChange({ id: "web_old", userId: "usr_demo_sam" });
    expect(pending).toMatchObject({ state: "waiting", doing: "Adding credit", again: null, elsewhere: "/auth/start?fresh=1&next=%2Fconsole%2Fcustomers%2Fusr_demo_priya%3Ftab%3Dcredit" });
    // Being asked changes nothing: the change still needs the confirmation.
    expect(await finishPausedChange()).toBeNull();
    expect(made).toEqual([]);
  });

  it("is carried out once on return, with what was typed, and says so", async () => {
    browser.session = sam("web_old", OLD);
    await pressed(() => addCredit("usr_demo_priya", 50));
    await confirmAs(sam("web_new", 0));
    expect(await pendingChange({ id: "web_new", userId: "usr_demo_sam" })).toEqual({ state: "confirmed", doing: "Adding credit", again: null });
    expect(await finishPausedChange()).toEqual({ ok: true, message: "$50.00 of credit added." });
    expect(made).toEqual(["added 50 to usr_demo_priya"]);
    expect(await finishPausedChange()).toBeNull();
    expect(await pendingChange({ id: "web_new", userId: "usr_demo_sam" })).toBeNull();
    expect(made).toHaveLength(1);
  });

  it("returns to the console's front page when the request names no page of the console", async () => {
    browser.session = sam("web_old", OLD);
    browser.referer = "https://elsewhere.example/operator-lookalike";
    expect(await pressed(() => addCredit("usr_demo_priya", 50))).toBe("/auth/start?fresh=1&next=%2Fconsole");
    browser.referer = null;
    expect(await pressed(() => addCredit("usr_demo_priya", 50))).toBe("/auth/start?fresh=1&next=%2Fconsole");
  });

  it("is not made when someone else confirms", async () => {
    browser.session = sam("web_old", OLD);
    await pressed(() => addCredit("usr_demo_priya", 50));
    await confirmAs(sam("web_new", 0, { userId: "usr_demo_owner", name: "Dana Okafor" }));
    expect(await pendingChange({ id: "web_new", userId: "usr_demo_sam" })).toBeNull();
    expect(await finishPausedChange()).toBeNull();
    expect(made).toEqual([]);
    expect(await rowsOf("paused_changes")).toEqual([]);
  });

  it("is not made when its operator comes back without confirming, and they are told", async () => {
    browser.session = sam("web_old", OLD);
    await pressed(() => addCredit("usr_demo_priya", 50));
    expect(await pausedChanges().cancel("web_old")).toBe("/console/customers/usr_demo_priya?tab=credit");
    expect(await pendingChange({ id: "web_old", userId: "usr_demo_sam" })).toEqual({ state: "cancelled" });
    expect(await finishPausedChange()).toBeNull();
    expect(made).toEqual([]);
  });

  it("is not made when its operator comes back late, and they are told", async () => {
    vi.useFakeTimers({ now: Date.now(), toFake: ["Date"] });
    try {
      browser.session = sam("web_old", OLD);
      await pressed(() => addCredit("usr_demo_priya", 50));
      vi.advanceTimersByTime(PAUSE_MINUTES * 60_000);
      await confirmAs(sam("web_new", 0));
      expect(await pendingChange({ id: "web_new", userId: "usr_demo_sam" })).toEqual({ state: "late" });
      expect(await finishPausedChange()).toBeNull();
      expect(made).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("is still refused on return if the new sign-in is itself too old", async () => {
    browser.session = sam("web_old", OLD);
    await pressed(() => addCredit("usr_demo_priya", 50));
    const stale = sam("web_new", OLD);
    await pausedChanges().signedIn({ from: "web_old", to: "web_new", userId: "usr_demo_sam", authenticatedAt: null });
    browser.session = stale;
    expect(await finishPausedChange()).toEqual({ ok: false, message: SIGN_IN_AGAIN });
    expect(made).toEqual([]);
    // Refused, and not paused a second time: one confirmation is asked for one press.
    expect(await rowsOf("paused_changes")).toEqual([]);
  });

  it("asks once more before one that can't be taken back, and makes it only then", async () => {
    browser.session = sam("web_old", OLD);
    await pressed(() => refund("pay_1"));
    await confirmAs(sam("web_new", 0));
    expect(await pendingChange({ id: "web_new", userId: "usr_demo_sam" })).toEqual({ state: "confirmed", doing: "Refunding the payment", again: { title: "Refund pay_1?", body: "This can't be undone.", confirm: "Refund" } });
    expect(made).toEqual([]);
    expect(await finishPausedChange()).toEqual({ ok: true, message: "Payment refunded." });
    expect(made).toEqual(["refunded pay_1"]);
  });

  it("hands what is shown once straight to the page, and keeps it nowhere", async () => {
    browser.session = sam("web_old", OLD);
    await pressed(() => issueKey("Render agent"));
    await confirmAs(sam("web_new", 0));
    expect(await finishPausedChange()).toEqual({ ok: true, message: "Key issued.", shown: { title: "Copy the key now", description: "It's shown once.", value: "lpk_test_only", kind: "secret" } });
    expect(await rowsOf("paused_changes")).toEqual([]);
  });

  it("says what the change itself answered when it didn't go through", async () => {
    browser.session = sam("web_old", OLD);
    await pressed(() => addCredit("usr_demo_priya", 5000));
    await confirmAs(sam("web_new", 0));
    expect(await finishPausedChange()).toEqual({ ok: false, message: "The grant doesn't have that much left to give out. Nothing was added." });

    browser.session = sam("web_old", OLD);
    await pressed(() => refund("pay_gone"));
    await confirmAs(sam("web_newer", 0));
    expect(await finishPausedChange()).toEqual({ ok: false, message: "That is no longer there. Nothing was changed." });
  });

  it("doesn't repeat an error's own words to the page", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    browser.session = sam("web_old", OLD);
    await pressed(() => breaks());
    await confirmAs(sam("web_new", 0));
    const outcome = await finishPausedChange();
    expect(outcome).toMatchObject({ ok: false });
    expect(outcome?.message).not.toContain("ECONNREFUSED");
    logged.mockRestore();
  });

  it("doesn't send a viewer to sign in for a change their role can't make", async () => {
    await operators().add({ userId: "usr_demo_sam", name: "Sam Whitfield", email: "sam@example.test" }, "viewer", "usr_demo_owner");
    browser.session = sam("web_old", OLD, { operatorSource: "grant" });
    await expect(refund("pay_1")).rejects.not.toBeInstanceOf(Sent);
    expect(await rowsOf("paused_changes")).toEqual([]);
  });

  it("refuses two changes of one name, since the name is how a paused one is found again", () => {
    expect(() => change("test_refund", { doing: "", done: "" }, async () => undefined)).toThrow("Two changes are named test_refund");
  });
});

describe("the console's record of changes", () => {
  it("says who changed what, to what, and what was done", async () => {
    browser.session = sam("web_1", 1);
    await addCredit("usr_demo_priya", 50);
    await issueKey("Build server");
    await notes("text-to-video", null);
    await notes("text-to-video", "Markup 1.4.");
    expect(await record()).toEqual([
      ["Sam Whitfield", "test_notes", "text-to-video", "Markup 1.4."],
      ["Sam Whitfield", "test_notes", "text-to-video", "Saved text-to-video."],
      ["Sam Whitfield", "test_issue_key", "Build server", "Key issued."],
      ["Sam Whitfield", "test_add_credit", "usr_demo_priya", "$50.00 of credit added."],
    ]);
    // What a change answers with once is never written down.
    expect(JSON.stringify(await rowsOf("operator_audit"))).not.toContain("lpk_test_only");
  });

  it("says when one failed, without the words of an error nobody wrote for the page", async () => {
    browser.session = sam("web_1", 1);
    await addCredit("usr_demo_priya", 5000);
    await refund("pay_gone");
    await expect(breaks()).rejects.toThrow();
    expect((await record()).map(([, , , detail]) => detail)).toEqual([
      "failed: it didn't go through",
      "failed: That is no longer there. Nothing was changed.",
      "failed: The grant doesn't have that much left to give out. Nothing was added.",
    ]);
  });

  it("writes a paused change once, when it is carried out", async () => {
    browser.session = sam("web_old", OLD);
    await pressed(() => addCredit("usr_demo_priya", 50));
    expect(await record()).toEqual([]);
    await confirmAs(sam("web_new", 0));
    await finishPausedChange();
    expect(await record()).toEqual([["Sam Whitfield", "test_add_credit", "usr_demo_priya", "$50.00 of credit added."]]);
  });

  it("leaves alone a change that writes its own entry, and one nobody was allowed to make", async () => {
    browser.session = sam("web_1", 1);
    await writesItsOwn();
    browser.session = sam("web_2", 1, { role: "user" });
    expect(await addCredit("usr_demo_priya", 50)).toEqual({ ok: false, error: "Operator role required" });
    browser.session = null;
    await addCredit("usr_demo_priya", 50);
    expect(await record()).toEqual([["Sam Whitfield", "operator_create_invitation", "inv_1", "member"]]);
  });
});
