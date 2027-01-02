import { describe, expect, it, vi } from "vitest";

import { NotAllowed, createApiClient, createMockProvider, type PaymentProvider } from "./index";

const NORTHLIGHT = "wsp_northlight";
const PEOPLE = {
  ines: { id: "usr_demo_ines", name: "Inés Castellanos" },
  adam: { id: "usr_demo_adam", name: "Jo Rivera" },
  priya: { id: "usr_demo_priya", name: "Priya Raman" },
  sam: { id: "usr_demo_sam", name: "Sam Whitfield" },
};
/** Someone working in Northlight, in a workspace named, or in the one they start in when that is null. */
const as = (provider: PaymentProvider, who: keyof typeof PEOPLE, workspaceId: string | null = NORTHLIGHT) =>
  createApiClient({ env: { MOCK_ONLY: "1" }, provider, user: PEOPLE[who], workspaceId: workspaceId ?? (who === "sam" ? "wsp_company" : PEOPLE[who].id) });

describe("accounts", () => {
  it("lists the workspace someone starts in first, then the others, with the invitations waiting", async () => {
    const { data } = await as(createMockProvider(), "adam", null).listAccounts();
    expect(data.current).toBe("usr_demo_adam");
    expect(data.accounts.map((entry) => [entry.kind, entry.name, entry.role])).toEqual([
      ["workspace", "Jo Rivera", "owner"],
      ["workspace", "Northlight Studio", "admin"],
    ]);
    expect(data.accounts[1]?.credits).toBe(36660);
    expect(data.invitations.map((entry) => entry.workspace_name)).toEqual(["Harbour Films"]);
  });

  it("the current account decides whose credit, plan and usage are read", async () => {
    const provider = createMockProvider();
    expect((await as(provider, "adam", null).getCreditBalance()).data.credits).toBe(2480);
    expect((await as(provider, "adam").getCreditBalance()).data.credits).toBe(36660);
    expect((await as(provider, "adam", null).getAccount()).data.plan).toBeNull();
    expect((await as(provider, "adam").getAccount()).data.plan?.name).toBe("Studio");
  });

  it("falls back to where they start for a workspace the person isn't in", async () => {
    const api = as(createMockProvider(), "sam");
    expect((await api.listAccounts()).data.current).toBe("wsp_company");
    await expect(api.getWorkspace()).rejects.toBeInstanceOf(NotAllowed);
  });
});

describe("the main flow: create, invite, join, see members", () => {
  it("a person creates a workspace, invites someone, and they join with the role they were given", async () => {
    const provider = createMockProvider();
    const workspace = (await as(provider, "adam", null).createWorkspace("Tide Pool")).data;
    const owner = as(provider, "adam", workspace.id);
    expect((await owner.getWorkspace()).data).toMatchObject({ role: "owner", members: [{ user_id: "usr_demo_adam", role: "owner" }] });
    expect((await owner.getCreditBalance()).data.credits).toBe(0);

    const invitation = (await owner.inviteMember({ email: "sam@example.test", role: "member" })).data;
    expect((await owner.getWorkspace()).data?.invitations.map((entry) => entry.email)).toEqual(["sam@example.test"]);

    const invitee = as(provider, "sam", null);
    expect((await invitee.getInvitation(invitation.token)).data).toMatchObject({ workspace_name: "Tide Pool", invited_by_name: "Jo Rivera" });
    expect((await invitee.acceptInvitation(invitation.token)).data.id).toBe(workspace.id);
    expect((await invitee.listAccounts()).data.accounts.map((entry) => entry.id)).toContain(workspace.id);

    const detail = (await owner.getWorkspace()).data;
    expect(detail?.members.map((member) => [member.name, member.role])).toEqual([["Jo Rivera", "owner"], ["Sam Whitfield", "member"]]);
    expect(detail?.invitations).toEqual([]);
  });
});

describe("the company's workspace", () => {
  it("is paid for by the instance, so nobody buys anything in it", async () => {
    const provider = createMockProvider();
    const owner = as(provider, "sam", null);
    expect((await owner.listAccounts()).data.accounts[0]).toMatchObject({ id: "wsp_company", role: "owner", paid_by: "instance" });
    await expect(owner.buyCreditPack("pck_usd25", crypto.randomUUID())).rejects.toBeInstanceOf(NotAllowed);
    await expect(owner.changePlan("pln_creator")).rejects.toBeInstanceOf(NotAllowed);
    await expect(owner.transferOwnership("usr_demo_priya")).rejects.toThrow("whoever runs this instance");
  });

  it("is one of a customer's workspaces when they are invited, beside their own", async () => {
    const provider = createMockProvider();
    const { token } = await provider.workspaces.invite("wsp_company", { email: null, role: "member", invitedBy: "usr_demo_sam" });
    await as(provider, "adam", null).acceptInvitation(token);
    const { accounts } = (await as(provider, "adam", "wsp_company").listAccounts()).data;
    expect(accounts.map(({ id, role, paid_by }) => [id, role, paid_by])).toEqual([["usr_demo_adam", "owner", "customer"], ["wsp_company", "member", "instance"], ["wsp_northlight", "admin", "customer"]]);
  });

  it("has its people on Team, so nobody is added, changed or removed here, and leaving it is leaving the Team", async () => {
    const provider = createMockProvider();
    const owner = as(provider, "sam", null);
    await expect(owner.inviteMember({ email: null, role: "member" })).rejects.toThrow("managed in the console");
    await expect(owner.setMemberRole("usr_demo_priya", "admin")).rejects.toThrow("managed in the console");
    await expect(owner.removeMember("usr_demo_priya")).rejects.toThrow("managed in the console");
    await expect(as(provider, "priya", "wsp_company").leaveWorkspace()).rejects.toThrow("whoever runs this instance");
    let left = 0;
    const leaving = createApiClient({ env: { MOCK_ONLY: "1" }, provider, user: PEOPLE.priya, workspaceId: "wsp_company", leaveCompany: async () => void (left += 1) });
    expect((await leaving.leaveWorkspace()).data).toBe(true);
    expect(left).toBe(1);
  });
});

describe("what each role may do", () => {
  it("only the owner changes the plan or buys credit", async () => {
    const provider = createMockProvider();
    await expect(as(provider, "adam").buyCreditPack("pck_usd25", crypto.randomUUID())).rejects.toBeInstanceOf(NotAllowed);
    await expect(as(provider, "priya").changePlan("pln_creator")).rejects.toBeInstanceOf(NotAllowed);
    expect((await as(provider, "ines").buyCreditPack("pck_usd25", crypto.randomUUID())).data.credits).toBe(36660 + 2500);
    // The workspace was charged, not the owner's own account.
    expect((await as(provider, "ines", null).getCreditBalance()).data.credits).toBe(10810);
  });

  it("admins manage people and keys; members do neither", async () => {
    const provider = createMockProvider();
    const admin = as(provider, "adam");
    const member = as(provider, "priya");
    await expect(member.inviteMember({ email: "new@example.test", role: "member" })).rejects.toBeInstanceOf(NotAllowed);
    await expect(member.removeMember("usr_demo_tomas")).rejects.toBeInstanceOf(NotAllowed);
    await expect(member.listApiKeys()).rejects.toBeInstanceOf(NotAllowed);
    await expect(member.renameWorkspace("Mine now")).rejects.toBeInstanceOf(NotAllowed);
    expect((await member.getWorkspace()).data?.invitations).toEqual([]);

    expect((await admin.setMemberRole("usr_demo_priya", "admin")).data.role).toBe("admin");
    expect((await admin.removeMember("usr_demo_tomas")).data).toBe(true);
    expect((await admin.renameWorkspace("Northlight")).data.name).toBe("Northlight");
    expect(Array.isArray((await admin.listApiKeys()).data)).toBe(true);
  });

  it("says what each person may spend a month, and holds them to it", async () => {
    const provider = createMockProvider();
    const [owner, admin, member] = [as(provider, "ines"), as(provider, "adam"), as(provider, "priya")];
    const limitOf = async (client: typeof owner) => (await client.getWorkspace()).data?.members.find(({ user_id }) => user_id === "usr_demo_priya")?.limit ?? null;
    await expect(member.setMemberLimit("usr_demo_priya", null)).rejects.toBeInstanceOf(NotAllowed);
    await expect(admin.setMemberLimit("usr_demo_ines", 5)).rejects.toBeInstanceOf(NotAllowed);
    await expect(admin.setMemberLimit("usr_demo_priya", 0)).rejects.toThrow("isn’t an amount");
    await expect(as(provider, "sam", "wsp_company").setMemberLimit("usr_demo_priya", 5)).rejects.toThrow("managed in the console");

    const { spent } = (await limitOf(member))!;
    await admin.setMemberLimit("usr_demo_priya", Math.ceil(spent) + 1);
    const still = { kind: "video", app: "text-to-video", prompt: "x", aspect: "16:9", duration_seconds: 5, resolution: "720p" } as const;
    expect((await member.quoteGeneration(still)).data).toMatchObject({ affordable: false, limit_left: Math.ceil(spent) + 1 - spent });
    await expect(member.createGeneration(still)).rejects.toThrow("left to spend this month");
    expect((await owner.quoteGeneration(still)).data.limit_left).toBeUndefined();
    // They are told what they may still spend where they are working, and never what the workspace has.
    const current = (await member.listAccounts()).data;
    expect(current.accounts.find(({ id }) => id === current.current)).toMatchObject({ withheld: true, limit_left: Math.ceil(spent) + 1 - spent });

    await admin.setMemberLimit("usr_demo_priya", null);
    expect([await limitOf(owner), (await member.quoteGeneration(still)).data.affordable]).toEqual([null, true]);
  });

  it("nobody but the owner touches the owner, and only the owner transfers", async () => {
    const provider = createMockProvider();
    const admin = as(provider, "adam");
    await expect(admin.removeMember("usr_demo_ines")).rejects.toBeInstanceOf(NotAllowed);
    await expect(admin.setMemberRole("usr_demo_ines", "member")).rejects.toBeInstanceOf(NotAllowed);
    await expect(admin.transferOwnership("usr_demo_adam")).rejects.toBeInstanceOf(NotAllowed);
    await expect(as(provider, "ines").leaveWorkspace()).rejects.toBeInstanceOf(NotAllowed);

    expect((await as(provider, "ines").transferOwnership("usr_demo_adam")).data.owner_id).toBe("usr_demo_adam");
    expect((await as(provider, "ines").getWorkspace()).data?.role).toBe("admin");
    expect((await as(provider, "ines").leaveWorkspace()).data).toBe(true);
    expect((await as(provider, "ines").listAccounts()).data.accounts.map((entry) => entry.id)).toEqual(["usr_demo_ines"]);
  });

  it("an admin can only cancel invitations to their own workspace", async () => {
    const provider = createMockProvider();
    expect((await as(provider, "adam").revokeInvitation("inv_adam")).data).toBe(false);
    expect((await as(provider, "adam").revokeInvitation("inv_lena")).data).toBe(true);
    expect((await as(provider, "adam").getWorkspace()).data?.invitations).toEqual([]);
  });
});

describe("usage in a workspace", () => {
  it("owners and admins see everyone's; a member sees only their own", async () => {
    const provider = createMockProvider();
    const all = (await as(provider, "adam").getUsage()).data;
    const own = (await as(provider, "priya").getUsage()).data;
    expect(all.entries.some((entry) => entry.member_id !== "usr_demo_adam")).toBe(true);
    expect(own.entries.every((entry) => entry.member_id === "usr_demo_priya")).toBe(true);
    expect(own.summary.credits).toBeLessThan(all.summary.credits);

    const members = (await as(provider, "priya").getWorkspace()).data?.members ?? [];
    expect(members.find((member) => member.user_id === "usr_demo_priya")?.credits).toBe(own.summary.credits);
    expect(members.filter((member) => member.user_id !== "usr_demo_priya").every((member) => member.credits === null)).toBe(true);
    await expect(as(provider, "priya").getMemberUsage()).rejects.toBeInstanceOf(NotAllowed);
  });

  it("breaks it down by member and key, and the rows add up to the total", async () => {
    const provider = createMockProvider();
    const rows = (await as(provider, "ines").getMemberUsage()).data;
    const total = (await as(provider, "ines").getUsage()).data.summary;
    expect(rows.reduce((sum, row) => sum + row.credits, 0)).toBe(total.credits);
    expect(rows.find((row) => row.kind === "key")).toMatchObject({ id: "key_northlight_render", role: null });
    expect(rows.find((row) => row.id === "usr_demo_ines")).toMatchObject({ kind: "member", role: "owner", name: "Inés Castellanos" });
  });

  it("someone removed keeps their line, as a former member", async () => {
    const provider = createMockProvider();
    await as(provider, "ines").removeMember("usr_demo_priya");
    expect((await as(provider, "ines").getMemberUsage()).data.find((row) => row.id === "usr_demo_priya")).toMatchObject({ kind: "former_member", name: "Priya Raman" });
  });
});

describe("a suspended workspace", () => {
  it("can't be spent from, while its members' own accounts still work", async () => {
    const provider = createMockProvider();
    await provider.workspaces.setStatus(NORTHLIGHT, "paused");
    const request = { app: "text-to-image", prompt: "A lighthouse at dusk" } as Parameters<ReturnType<typeof createApiClient>["createGeneration"]>[0];
    await expect(as(provider, "adam").createGeneration(request)).rejects.toThrow("suspended");
    expect((await as(provider, "adam", null).createGeneration(request)).data.id).toBeTruthy();
  });
});

describe("what belongs to the workspace", () => {
  const shot = { kind: "image", app: "text-to-image", prompt: "A lighthouse at dusk", aspect: "16:9", duration_seconds: null, resolution: "720p" } as Parameters<ReturnType<typeof createApiClient>["createGeneration"]>[0];

  it("what someone makes is theirs alone until they share it, and theirs to take back and delete", async () => {
    const provider = createMockProvider();
    const jo = as(provider, "adam");
    const priya = as(provider, "priya");
    const has = async (client: typeof jo, id: string) => (await client.listMedia()).data.find((item) => item.id === id);
    expect(await has(jo, "med_harbour_northlight")).toMatchObject({ mine: true, shared: false });
    expect(await has(priya, "med_harbour_northlight")).toBeUndefined();

    // Priya can't see it, so can't share it either, and is told nothing by trying.
    expect((await priya.shareMedia("med_harbour_northlight", true)).data).toBeNull();
    expect((await jo.shareMedia("med_harbour_northlight", true)).data).toMatchObject({ shared: true });
    expect(await has(priya, "med_harbour_northlight")).toMatchObject({ mine: false, shared: true, made_by: "Jo Rivera" });
    expect((await priya.shareMedia("med_harbour_northlight", false)).data).toBeNull();
    expect((await priya.deleteMedia("med_harbour_northlight")).data).toBe(false);

    await jo.shareMedia("med_harbour_northlight", false);
    expect(await has(priya, "med_harbour_northlight")).toBeUndefined();
  });

  it("an owner doesn't see what nobody shared, and another workspace's things are nowhere", async () => {
    const provider = createMockProvider();
    const seen = (await as(provider, "ines").listMedia()).data;
    expect(seen.every((item) => item.mine || item.shared)).toBe(true);
    expect(seen.map((item) => item.id)).not.toContain("med_harbour_northlight");
    const own = (await as(provider, "adam", null).listMedia()).data;
    expect(own.length).toBeGreaterThan(0);
    expect(own.some((item) => seen.some((entry) => entry.id === item.id))).toBe(false);
    expect((await as(provider, "adam", null).shareMedia("med_kitchen_northlight", false)).data).toBeNull();
  });

  it("a new workspace starts with an empty library and no keys", async () => {
    const provider = createMockProvider();
    const workspace = (await as(provider, "adam", null).createWorkspace("Tide Pool")).data;
    expect((await as(provider, "adam", workspace.id).listMedia()).data).toEqual([]);
    expect((await as(provider, "adam", workspace.id).listApiKeys()).data).toEqual([]);
    expect((await as(provider, "adam", workspace.id).listConversations()).data).toEqual([]);
  });

  it("a generation is read by who made it, in the workspace it was made in", async () => {
    const provider = createMockProvider();
    const made = (await as(provider, "priya").createGeneration(shot)).data;
    expect((await as(provider, "priya").getGeneration(made.id)).data?.id).toBe(made.id);
    expect((await as(provider, "adam").getGeneration(made.id)).data).toBeNull();
    expect((await as(provider, "adam").listGenerations()).data.map((entry) => entry.id)).not.toContain(made.id);
    expect((await as(provider, "priya", null).getGeneration(made.id)).data).toBeNull();
  });

  it("chats in a workspace are each member's own", async () => {
    const provider = createMockProvider();
    const input = { text: "Why does this shot look flat?", app: null, aspect: "16:9", duration_seconds: 5 } as Parameters<ReturnType<typeof createApiClient>["createConversation"]>[0];
    const chat = (await as(provider, "priya").createConversation(input)).data;
    expect((await as(provider, "priya").listConversations()).data.map((entry) => entry.id)).toContain(chat.id);
    expect((await as(provider, "adam").listConversations()).data.map((entry) => entry.id)).not.toContain(chat.id);
    expect((await as(provider, "adam").getConversation(chat.id)).data).toBeNull();
    expect((await as(provider, "priya", null).getConversation(chat.id)).data).toBeNull();
    expect((await as(provider, "adam").deleteConversation(chat.id)).data).toBe(false);
  });

  it("a private character is its maker's until they share it with the workspace; a public one is everyone's", async () => {
    const provider = createMockProvider();
    const input = { name: "Quay Foreman", tagline: "Runs the harbour set.", description: "Keeps a shoot on schedule.", greeting: "What's first up?", mature: false };
    const kept = (await as(provider, "priya").createCharacter({ ...input, visibility: "private" } as Parameters<ReturnType<typeof createApiClient>["createCharacter"]>[0])).data;
    expect((await as(provider, "priya").getCharacter(kept.slug)).data).toMatchObject({ mine: true, author: "Priya Raman" });
    expect((await as(provider, "adam").getCharacter(kept.slug)).data).toBeNull();
    expect((await as(provider, "adam").updateCharacter(kept.slug, { shared: true })).data).toBeNull();

    await as(provider, "priya").updateCharacter(kept.slug, { shared: true });
    expect((await as(provider, "adam").getCharacter(kept.slug)).data).toMatchObject({ mine: false, author: "Priya Raman" });
    expect((await as(provider, "adam").updateCharacter(kept.slug, { name: "Mine now" })).data).toBeNull();
    expect((await as(provider, "adam", null).getCharacter(kept.slug)).data).toBeNull();
    expect((await as(provider, "priya", null).getCharacter(kept.slug)).data).toBeNull();
    expect((await as(provider, "priya", null).listCharacters({ scope: "mine" })).data.map((entry) => entry.slug)).not.toContain(kept.slug);

    const open = (await as(provider, "priya").createCharacter({ ...input, name: "Open Quay", visibility: "public" } as Parameters<ReturnType<typeof createApiClient>["createCharacter"]>[0])).data;
    expect((await as(provider, "sam", null).getCharacter(open.slug)).data).toMatchObject({ mine: false });
  });

  it("keys are the workspace's: they say who made them and spend its credit", async () => {
    const provider = createMockProvider();
    const admin = as(provider, "adam");
    expect((await admin.listApiKeys()).data.map((key) => [key.label, key.created_by])).toEqual([["Render queue", "Inés Castellanos"]]);
    const key = (await admin.createApiKey("Edit bay")).data;
    expect(key.created_by).toBe("Jo Rivera");
    expect((await as(provider, "adam", null).listApiKeys()).data.map((entry) => entry.id)).not.toContain(key.id);
    expect((await as(provider, "adam", null).revokeApiKey(key.id)).data).toBeNull();
    expect((await admin.verifyApiKey(key.secret)).data).toMatchObject({ id: key.id, workspace_id: NORTHLIGHT });

    // The key itself works in the workspace with no person behind it, and only to make things.
    const viaKey = createApiClient({ env: { MOCK_ONLY: "1" }, provider, workspaceId: NORTHLIGHT, viaApiKey: true });
    expect((await viaKey.getCreditBalance()).data).toMatchObject({ credits: 0, withheld: true });
    expect((await viaKey.createGeneration(shot)).data.id).toBeTruthy();
    await expect(viaKey.createApiKey("Another")).rejects.toBeInstanceOf(NotAllowed);
  });

  it("a workspace's key sees what was shared and what it made, and shares nothing of anyone's", async () => {
    const provider = createMockProvider();
    const viaKey = createApiClient({ env: { MOCK_ONLY: "1" }, provider, workspaceId: NORTHLIGHT, viaApiKey: true });
    const input = { name: "Key Grip", tagline: "", description: "Rigs the lights.", greeting: "Where do you want it?", look: "", visibility: "private", mature: false } as const;
    const { slug } = (await as(provider, "priya").createCharacter(input)).data;
    expect((await viaKey.getCharacter(slug)).data).toBeNull();
    await as(provider, "priya").updateCharacter(slug, { shared: true });
    expect((await viaKey.getCharacter(slug)).data).toMatchObject({ mine: false });
    expect((await viaKey.listMedia()).data.every((item) => item.shared || item.mine)).toBe(true);
    await expect(viaKey.shareMedia("med_any", true)).rejects.toBeInstanceOf(NotAllowed);
  });

  it("tells only its owner and admins what is left, and warns them when that is low", async () => {
    const provider = createMockProvider();
    const members = await provider.workspaces.listMembers(NORTHLIGHT);
    const plain = members.find(({ role }) => role === "member")!;
    const member = createApiClient({ env: { MOCK_ONLY: "1" }, provider, user: { id: plain.user_id, name: plain.name }, workspaceId: NORTHLIGHT });
    const here = async (client: typeof member) => (await client.listAccounts()).data.accounts.find(({ id }) => id === NORTHLIGHT);
    expect((await member.getCreditBalance()).data).toMatchObject({ credits: 0, withheld: true, allowance: { available: "0" } });
    expect(await here(member)).toMatchObject({ credits: 0, withheld: true });
    expect(await here(as(provider, "adam"))).toMatchObject({ credits: 36660 });
    expect((await here(as(provider, "adam")))?.low).toBeUndefined();

    const allocation = (await provider.budgets.getAllocation(NORTHLIGHT))!;
    vi.spyOn(provider.budgets, "getAllocation").mockResolvedValue({ ...allocation, available: { ...allocation.available, amount: "0.01" } });
    expect(await here(as(provider, "adam"))).toMatchObject({ low: true });
    expect((await here(member))?.low).toBeUndefined();
    await expect(member.createGeneration(shot)).rejects.toThrow(/Northlight Studio doesn't have enough left for this. Ask .+ to add more/);
    await expect(as(provider, "adam").createGeneration(shot)).rejects.toThrow(/the balance doesn't cover it/);
  });
});

describe("chats from before there were workspaces", () => {
  it("are in someone's own workspace, can be carried on there, and are in no other", async () => {
    const provider = createMockProvider();
    const before = createApiClient({ env: { MOCK_ONLY: "1" }, provider, user: PEOPLE.adam });
    const message = { text: "A tide pool at dawn", app: null, aspect: "16:9" as const, duration_seconds: 5, attachment_ids: [] };
    const { id } = (await before.createConversation(message)).data;
    const own = as(provider, "adam", null);
    expect((await own.listConversations()).data.map((entry) => entry.id)).toContain(id);
    expect((await own.sendMessage(id, message)).data?.messages).toHaveLength(4);
    expect((await own.getConversation(id)).data?.id).toBe(id);
    expect((await as(provider, "adam").getConversation(id)).data).toBeNull();
  });
});
