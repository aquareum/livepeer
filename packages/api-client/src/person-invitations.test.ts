import { describe, expect, it } from "vitest";

import { PersonInvitationRefused, createPersonInvitations, invitePath, memoryPersonInvitationStore, personInvitationIn } from "./person-invitations";

const T0 = Date.parse("2026-12-05T09:00:00Z");
const DAY = 86_400_000;

function open() {
  let at = T0;
  const store = memoryPersonInvitationStore();
  const invitations = createPersonInvitations({ store, hash: (token) => `hashed:${token}`, now: () => at });
  return { invitations, store, pass: (ms: number) => void (at += ms) };
}
const tokenOf = (path: string) => personInvitationIn(path)!;

describe("the path of an invitation", () => {
  it("is read back out of the place a sign-in returns to", () => {
    expect(personInvitationIn(invitePath("ivt_abc"))).toBe("ivt_abc");
    expect(personInvitationIn("/invite/ivt_abc?from=mail#top")).toBe("ivt_abc");
    expect(personInvitationIn("/invite/")).toBeNull();
    expect(personInvitationIn("/invite/ivt_abc/more")).toBeNull();
    expect(personInvitationIn("/join/operator/opi_abc")).toBeNull();
    expect(personInvitationIn("/")).toBeNull();
  });
});

describe("invitations for new people", () => {
  it("makes a link for one person that lasts seven days unless told otherwise, and keeps only its hash", async () => {
    const { invitations, store } = open();
    const made = await invitations.create({ label: "  Ola at Fathom  ", by: "usr_sam" });
    expect(made).toMatchObject({ label: "Ola at Fathom", max_uses: 1, used: 0, status: "waiting", invited_by: "usr_sam", created_at: new Date(T0).toISOString(), expires_at: new Date(T0 + 7 * DAY).toISOString(), joined: [] });
    expect(made.id).toMatch(/^pinv_/);
    expect(made.path).toMatch(/^\/invite\/ivt_[A-Za-z0-9_-]{43}$/);

    const [kept] = await store.list(10);
    expect(kept!.tokenHash).toBe(`hashed:${tokenOf(made.path)}`);
    expect(JSON.stringify(kept)).not.toContain(`"${tokenOf(made.path)}"`);
    expect(JSON.stringify(await invitations.list())).not.toContain(tokenOf(made.path));
  });

  it("refuses a link with no name, a number of people out of range, or a day it can't run out on", async () => {
    const { invitations } = open();
    const refused = (input: Parameters<typeof invitations.create>[0]) => invitations.create(input).then(() => null, (cause: unknown) => (cause instanceof PersonInvitationRefused ? cause.code : "other"));
    expect(await refused({ label: "  ", by: null })).toBe("label");
    expect(await refused({ label: "x".repeat(61), by: null })).toBe("label");
    expect(await refused({ label: "Beta", maxUses: 0, by: null })).toBe("uses");
    expect(await refused({ label: "Beta", maxUses: 501, by: null })).toBe("uses");
    expect(await refused({ label: "Beta", maxUses: 1.5, by: null })).toBe("uses");
    expect(await refused({ label: "Beta", expiresAt: new Date(T0).toISOString(), by: null })).toBe("expiry");
    expect(await refused({ label: "Beta", expiresAt: new Date(T0 + 91 * DAY).toISOString(), by: null })).toBe("expiry");
    expect(await refused({ label: "Beta", expiresAt: "soon", by: null })).toBe("expiry");
    expect(await refused({ label: "Beta", maxUses: 500, expiresAt: new Date(T0 + 90 * DAY).toISOString(), by: null })).toBeNull();
  });

  it("admits as many people as it was made for, counts each once, and then is full", async () => {
    const { invitations, pass } = open();
    const made = await invitations.create({ label: "December beta", maxUses: 2, by: "usr_sam" });
    const token = tokenOf(made.path);
    expect(await invitations.read(token)).toEqual({ state: "waiting" });

    expect(await invitations.redeem(token, "usr_ola")).toBe(true);
    pass(1000);
    // Ola again, before her account exists: the same place, not a second one.
    expect(await invitations.redeem(token, "usr_ola")).toBe(true);
    expect(await invitations.redeem(token, "usr_ben")).toBe(true);
    expect(await invitations.redeem(token, "usr_cy")).toBe(false);
    expect(await invitations.read(token)).toEqual({ state: "full" });
    // Full for a newcomer, still good for someone who came through it.
    expect(await invitations.redeem(token, "usr_ola")).toBe(true);

    expect(await invitations.list()).toMatchObject([{ id: made.id, used: 2, status: "full", joined: [{ user_id: "usr_ben" }, { user_id: "usr_ola", joined_at: new Date(T0).toISOString() }] }]);
  });

  it("lets nobody in with a link that ran out, was withdrawn or never existed", async () => {
    const { invitations, pass } = open();
    const withdrawn = await invitations.create({ label: "Withdrawn", maxUses: 5, by: null });
    expect(await invitations.redeem(tokenOf(withdrawn.path), "usr_ola")).toBe(true);
    expect(await invitations.revoke(withdrawn.id)).toBe(true);
    expect(await invitations.revoke(withdrawn.id)).toBe(false);
    expect(await invitations.revoke("pinv_nobody")).toBe(false);
    expect(await invitations.read(tokenOf(withdrawn.path))).toEqual({ state: "revoked" });
    expect(await invitations.redeem(tokenOf(withdrawn.path), "usr_ben")).toBe(false);

    const short = await invitations.create({ label: "Short", expiresAt: new Date(T0 + DAY).toISOString(), by: null });
    pass(DAY);
    expect(await invitations.read(tokenOf(short.path))).toEqual({ state: "expired" });
    expect(await invitations.redeem(tokenOf(short.path), "usr_ben")).toBe(false);

    expect(await invitations.read("ivt_made-up")).toEqual({ state: "unknown" });
    expect(await invitations.read("opi_not-this-kind")).toEqual({ state: "unknown" });
    expect(await invitations.read(`ivt_${"x".repeat(300)}`)).toEqual({ state: "unknown" });
    expect(await invitations.redeem("ivt_made-up", "usr_ben")).toBe(false);
  });

  it("lists links newest first, and drops one thirty days after it ended", async () => {
    const { invitations, pass } = open();
    const first = await invitations.create({ label: "First", by: null });
    pass(1000);
    const second = await invitations.create({ label: "Second", expiresAt: new Date(T0 + 60 * DAY).toISOString(), by: null });
    expect((await invitations.list()).map((invitation) => invitation.id)).toEqual([second.id, first.id]);

    pass(36 * DAY);
    expect((await invitations.list()).map((invitation) => [invitation.label, invitation.status])).toEqual([["Second", "waiting"], ["First", "expired"]]);
    pass(2 * DAY);
    expect((await invitations.list()).map((invitation) => invitation.label)).toEqual(["Second"]);
  });

  it("forgets who came through a link when their account is deleted, and leaves the place taken", async () => {
    const { invitations } = open();
    const made = await invitations.create({ label: "Beta", maxUses: 2, by: null });
    expect(await invitations.admittedBefore("usr_ola")).toBe(false);
    await invitations.redeem(tokenOf(made.path), "usr_ola");
    // Let in from now on, with or without the link, even once it is withdrawn.
    await invitations.revoke(made.id);
    expect(await invitations.admittedBefore("usr_ola")).toBe(true);
    expect(await invitations.forget("usr_ola")).toBe(1);
    expect(await invitations.admittedBefore("usr_ola")).toBe(false);
    expect(await invitations.forget("usr_ola")).toBe(0);
    expect(await invitations.list()).toMatchObject([{ used: 1, joined: [] }]);
  });
});
