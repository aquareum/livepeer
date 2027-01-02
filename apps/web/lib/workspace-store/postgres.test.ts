import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { emptyDatabase, everythingKept, testDatabase, useTestDatabase } from "../data/testing";
import { postgresWorkspaces } from "./postgres";

useTestDatabase();
const SECRET = "a-test-secret-that-is-long-enough-to-seal-with";
const store = () => postgresWorkspaces(testDatabase(), SECRET);
const ada = { id: "usr_ada", name: "Ada Quill", email: "ada@example.test" };
const ben = { id: "usr_ben", name: "Ben Ochre", email: "Ben@Example.test" };
const cat = { id: "usr_cat", name: "Cat Umber", email: null };

beforeEach(async () => {
  await emptyDatabase();
  for (const person of [ada, ben, cat]) await store().openFor(person);
});
const roles = async (id: string) => Object.fromEntries((await store().listMembers(id)).map((member) => [member.user_id, member.role]));

describe("workspaces kept by the instance", () => {
  it("gives everyone one of their own with their id, once, however often or at once they come in", async () => {
    const dee = { id: "usr_dee", name: "Dee Sand" };
    await Promise.all([store().openFor(dee), store().openFor(dee)]);
    const mine = await store().openFor(dee);
    expect(mine).toMatchObject([{ role: "owner", workspace: { id: dee.id, name: "Dee Sand", owner_id: dee.id, paid_by: "customer", member_count: 1 } }]);
  });

  it("starts whoever runs the instance in their own, and lists the team's next with the first one first", async () => {
    const company = await store().create({ name: "My team", ownerId: "usr_sam", paidBy: "instance" });
    await store().seat(company.id, { id: "usr_sam", name: "Sam" }, "owner");
    const marketing = await store().create({ name: "Marketing", ownerId: "usr_sam", paidBy: "instance" });
    expect((await store().openFor({ id: "usr_sam", name: "Sam" })).map(({ workspace }) => workspace.id)).toEqual(["usr_sam", company.id, marketing.id]);
  });

  it("lets a link be used once, and by nobody else when it is for an address", async () => {
    const { id } = await store().create({ name: "Studio", ownerId: ada.id });
    const open = await store().invite(id, { email: null, role: "member", invitedBy: ada.id });
    const both = await Promise.allSettled([store().acceptInvitation(open.token, ben.id), store().acceptInvitation(open.token, cat.id)]);
    expect(both.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(Object.keys(await roles(id))).toHaveLength(2);

    const other = (await roles(id))[ben.id] ? cat : ben;
    const named = await store().invite(id, { email: "someone@example.test", role: "admin", invitedBy: ada.id });
    await expect(store().acceptInvitation(named.token, other.id)).rejects.toThrow("is for someone@example.test");
    expect((await store().getInvitation(named.token))?.status).toBe("pending");
  });

  it("finds an invitation by the address it is for, renews it when asked again, and ends it when withdrawn", async () => {
    const { id } = await store().create({ name: "Studio", ownerId: ada.id });
    const first = await store().invite(id, { email: "ben@example.test", role: "member", invitedBy: ada.id });
    const again = await store().invite(id, { email: " BEN@example.test ", role: "admin", invitedBy: ada.id });
    expect([again.id, again.token, again.role, again.invited_by_name]).toEqual([first.id, first.token, "admin", "Ada Quill"]);
    // Anyone can type an address. It brings up invitations only once the sign-in says it is theirs, and not after it stops saying so.
    expect(await store().listInvitationsForUser(ben.id)).toEqual([]);
    await store().prove(ben.id, "ben@example.test");
    expect((await store().listInvitationsForUser(ben.id)).map((invitation) => invitation.id)).toEqual([first.id]);
    expect(await store().listInvitationsForUser(cat.id)).toEqual([]);
    await store().prove(ben.id, null);
    expect(await store().listInvitationsForUser(ben.id)).toEqual([]);
    await store().prove(ben.id, "ben@example.test");
    await store().revokeInvitation(first.id);
    expect([await store().listInvitationsForUser(ben.id), await store().listInvitations(id)]).toEqual([[], []]);
    await expect(store().acceptInvitation(first.token, ben.id)).rejects.toThrow("no longer open");
  });

  it("keeps one owner in a customer's, and at least one in the company's, whoever goes at the same moment", async () => {
    const studio = await store().create({ name: "Studio", ownerId: ada.id });
    await store().acceptInvitation((await store().invite(studio.id, { email: null, role: "member", invitedBy: ada.id })).token, ben.id);
    await expect(store().removeMember(studio.id, ada.id)).rejects.toThrow("transferring");
    await expect(store().setMemberRole(studio.id, ada.id, "member")).rejects.toThrow("transferring");
    await expect(store().seat(studio.id, cat, "owner")).rejects.toThrow("the Team");
    await store().transferOwnership(studio.id, ben.id);
    expect(await roles(studio.id)).toEqual({ [ben.id]: "owner", [ada.id]: "admin" });
    await store().removeMember(studio.id, ada.id);
    expect(await roles(studio.id)).toEqual({ [ben.id]: "owner" });

    const company = await store().create({ name: "My team", ownerId: ada.id, paidBy: "instance" });
    await store().seat(company.id, ben, "owner");
    const gone = await Promise.allSettled([store().removeMember(company.id, ada.id), store().removeMember(company.id, ben.id)]);
    expect(gone.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    const [left] = await store().listMembers(company.id);
    expect((await store().get(company.id))?.owner_id).toBe(left?.user_id);
    await expect(store().transferOwnership(company.id, left!.user_id)).rejects.toThrow("whoever runs this instance");
  });

  it("takes someone's own workspace with them when they delete their account, and never one with others in it", async () => {
    const studio = await store().create({ name: "Studio", ownerId: ada.id });
    await store().acceptInvitation((await store().invite(studio.id, { email: null, role: "member", invitedBy: ada.id })).token, ben.id);
    await expect(store().forget(ada.id)).rejects.toThrow("Hand over");
    expect(await store().get(ada.id)).not.toBeNull();

    expect(await store().forget(ben.id)).toEqual([ben.id]);
    expect(await roles(studio.id)).toEqual({ [ada.id]: "owner" });
    expect(await store().get(ben.id)).toBeNull();
    expect((await store().forget(ada.id)).sort()).toEqual([ada.id, studio.id].sort());
    expect((await store().list()).map(({ id }) => id)).toEqual([cat.id]);
  });

  it("opens the team's first workspace once, and hands it on when its owner leaves", async () => {
    await Promise.all([store().openTeam(ada), store().openTeam(ada), store().openTeam(ben)]);
    const [team, ...others] = (await store().list()).filter(({ paid_by }) => paid_by === "instance");
    expect(others).toEqual([]);
    const next = team!.owner_id === ada.id ? ben : ada;
    await store().seat(team!.id, next, "owner");
    await store().forget(team!.owner_id);
    expect((await store().get(team!.id))?.owner_id).toBe(next.id);
  });

  it("keeps no name, address or link that someone with a copy of the database could read", async () => {
    const { id } = await store().create({ name: "Quiet Harbour", ownerId: ada.id });
    const { token } = await store().invite(id, { email: "new@example.test", role: "member", invitedBy: ada.id });
    const kept = await everythingKept();
    for (const secret of ["Ada Quill", "ada@example.test", "Quiet Harbour", "new@example.test", token]) expect(kept).not.toContain(secret);
  });
});
