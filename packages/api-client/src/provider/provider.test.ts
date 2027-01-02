import { afterEach, describe, expect, it, vi } from "vitest";

import { OutcomeUnknown, UnsupportedByProvider, balanceInCredits, createBatteriesProvider, createMockProvider, creditsFor, debitedCredits, isOperationRef, settledCredits, topUpCredits } from "./index";

afterEach(() => vi.unstubAllGlobals());

const rule = { creditsPerUsd: 100, default: 1.3, perApp: { "text-to-video": 1.5 } };
const usd = (amount: string) => ({ amount, currency: "USD" });

describe("pricing rules", () => {
  it("a retail price is wholesale cost, marked up, in credits, rounded up", () => {
    expect(creditsFor(0.4, "music", rule)).toBe(52);
    expect(creditsFor(0.4, "text-to-video", rule)).toBe(60);
    expect(creditsFor(0.0001, "chat", rule)).toBe(1);
  });

  it("a settled fee is charged as it was quoted, though it is paid in ether and comes back a hair off", () => {
    // Each price with the fee the network has settled for it, or one as far off.
    for (const [price, fee] of [[0.02, 0.020020705496132274], [0.024, 0.024024846595358728], [0.15, 0.15015], [0.15, 0.14985], [0.46, 0.46046]] as const) {
      expect(settledCredits(fee, rule)).toBe(debitedCredits(price, rule));
      expect(settledCredits(fee, { ...rule, inDollars: true })).toBe(debitedCredits(price, { ...rule, inDollars: true }));
    }
    expect(settledCredits(0.024024846595358728, rule)).toBe(3);
    expect(settledCredits(0.000001, rule)).toBe(1);
    expect(settledCredits(0, rule)).toBe(0);
  });

  it("a credit balance is the allocation's available amount", () => {
    expect(balanceInCredits({ available: usd("24.80") }, rule)).toBe(2480);
    expect(balanceInCredits({ available: usd("-3.00") }, rule)).toBe(0);
  });
});

describe("top-ups of the user's own amount", () => {
  const packs = [
    { id: "small", credits: 1000, price: usd("10.00"), popular: false, active: true },
    { id: "large", credits: 5500, price: usd("50.00"), popular: false, active: true },
    { id: "retired", credits: 4000, price: usd("30.00"), popular: false, active: false },
  ];

  it("pays the rate of the largest offered pack the amount reaches, and the base rate below the smallest", () => {
    expect(topUpCredits(37, packs, 100)).toBe(3700);
    expect(topUpCredits(60, packs, 100)).toBe(6600);
    expect(topUpCredits(5, packs, 100)).toBe(500);
  });

  it("the operator's limits must make sense", async () => {
    const { plans } = createMockProvider();
    expect(await plans.updateTopUpRange({ max: usd("250.00") })).toMatchObject({ enabled: true, min: usd("5.00"), max: usd("250.00") });
    await expect(plans.updateTopUpRange({ min: usd("0.00") })).rejects.toThrow();
    await expect(plans.updateTopUpRange({ min: usd("300.00") })).rejects.toThrow();
  });
});

describe("mock provider", () => {
  it("supports every area", () => {
    expect(Object.values(createMockProvider().features).every(Boolean)).toBe(true);
  });

  it("a credit pack is a one-off allocation top-up", async () => {
    const provider = createMockProvider();
    const before = await provider.budgets.getAllocation("usr_demo_adam");
    const after = await provider.budgets.topUpAllocation("usr_demo_adam", usd("25.00"), "ref-1");
    expect(Number(after.available.amount)).toBeCloseTo(Number(before?.available.amount) + 25);
    expect(Number(after.spent.amount)).toBe(Number(before?.spent.amount));
  });

  it("adds once per reference, and refuses a reference used for something else", async () => {
    const { budgets } = createMockProvider();
    const first = await budgets.topUpAllocation("usr_demo_adam", usd("25.00"), "ref-1");
    expect(await budgets.topUpAllocation("usr_demo_adam", usd("25.00"), "ref-1")).toEqual(first);
    expect(Number((await budgets.topUpAllocation("usr_demo_adam", usd("25.00"), "ref-2")).granted.amount)).toBeCloseTo(Number(first.granted.amount) + 25);
    await expect(budgets.topUpAllocation("usr_demo_adam", usd("50.00"), "ref-1")).rejects.toThrow();
    const grant = await budgets.createGrant({ label: "Pilot", amount: usd("100.00") });
    const funded = await budgets.fundGrant(grant.id, usd("10.00"), "ref-3");
    expect(funded.funded.amount).toBe("110.00");
    expect(await budgets.fundGrant(grant.id, usd("10.00"), "ref-3")).toEqual(funded);
  });

  it("takes as a reference what the engine takes", () => {
    for (const ref of ["a", crypto.randomUUID(), "x".repeat(200)]) expect(isOperationRef(ref)).toBe(true);
    for (const ref of ["", "x".repeat(201), "two words", "a\u0000", 5, undefined, null]) expect(isOperationRef(ref)).toBe(false);
  });

  it("provisions an allocation from a grant and refuses to over-allocate", async () => {
    const provider = createMockProvider();
    const grant = await provider.budgets.createGrant({ label: "Pilot", amount: usd("100.00") });
    const allocation = await provider.budgets.provisionAllocation({ userId: "usr_new", grantId: grant.id, amount: usd("60.00") });
    expect(allocation).toMatchObject({ status: "active", available: usd("60.00") });
    await expect(provider.budgets.provisionAllocation({ userId: "usr_other", grantId: grant.id, amount: usd("60.00") })).rejects.toThrow();
  });

  it("creates and edits credit packs, with one highlighted at most", async () => {
    const { plans } = createMockProvider();
    const pack = await plans.createCreditPack({ credits: 25000, price: usd("200.00"), popular: true, active: true });
    expect((await plans.listCreditPacks()).filter((entry) => entry.popular).map((entry) => entry.id)).toEqual([pack.id]);
    expect((await plans.listCreditPacks()).at(-1)?.id).toBe(pack.id);
    expect(await plans.updateCreditPack(pack.id, { active: false })).toMatchObject({ active: false, credits: 25000 });
    await expect(plans.createCreditPack({ credits: 0, price: usd("5.00"), popular: false, active: true })).rejects.toThrow();
    await expect(plans.updateCreditPack(pack.id, { price: usd("0.00") })).rejects.toThrow();
    await expect(plans.updateCreditPack("pck_nope", { active: true })).rejects.toThrow();
  });

  it("assigns and removes a plan", async () => {
    const provider = createMockProvider();
    const [plan] = await provider.plans.listPlans();
    expect((await provider.plans.assignPlan("usr_demo_adam", plan!.id))?.id).toBe(plan!.id);
    expect((await provider.plans.getUserPlan("usr_demo_adam"))?.name).toBe(plan!.name);
    await provider.plans.assignPlan("usr_demo_adam", null);
    expect(await provider.plans.getUserPlan("usr_demo_adam")).toBeNull();
  });

  it("pausing a user pauses their allocation", async () => {
    const provider = createMockProvider();
    await provider.identity.setUserStatus("usr_demo_adam", "paused");
    expect((await provider.budgets.getAllocation("usr_demo_adam"))?.status).toBe("paused");
  });

  it("summarises usage per user", async () => {
    const provider = createMockProvider();
    const summary = await provider.usage.getUsageSummary({ userId: "usr_demo_adam" });
    const entries = await provider.usage.listUsage({ userId: "usr_demo_adam", limit: 500 });
    expect(summary.jobs).toBe(entries.length);
    expect(summary.by_app.reduce((total, row) => total + row.credits, 0)).toBe(summary.credits);
  });
});

describe("paying by card on sample data", () => {
  it("adds a payment to the funding once, however often it is looked at", async () => {
    const { budgets, cards } = createMockProvider();
    const funded = async () => Number((await budgets.listGrants())[0]!.funded.amount);
    const before = await funded();
    const press = { amount: usd("25.00"), returnUrl: "https://acme.test/console/funding", requestRef: "press-0001" };
    const { id, url } = await cards.start(press);
    expect(url).toBe(`https://acme.test/console/funding?card_payment=${id}`);
    expect((await cards.start(press)).id).toBe(id);
    expect((await cards.read(id))?.state).toBe("adding");
    for (let look = 0; look < 3; look++) expect((await cards.read(id))?.state).toBe("added");
    expect(await funded()).toBeCloseTo(before + 25, 6);
    expect(await cards.read("cs_sample_none")).toBeNull();
  });
});

describe("who the mock provider has seen before", () => {
  it("knows its users and nobody else", async () => {
    const { identity } = createMockProvider();
    expect(await identity.isKnown("usr_demo_adam")).toBe(true);
    expect(await identity.isKnown("usr_new_ola")).toBe(false);
  });
});

describe("workspaces in the mock provider", () => {
  const NORTHLIGHT = "wsp_northlight";

  it("a workspace is an account: it has its own allocation, plan and usage", async () => {
    const provider = createMockProvider();
    expect((await provider.budgets.getAllocation(NORTHLIGHT))?.user_id).toBe(NORTHLIGHT);
    expect((await provider.plans.getUserPlan(NORTHLIGHT))?.name).toBe("Studio");
    expect((await provider.usage.getUsageSummary({ userId: NORTHLIGHT })).jobs).toBeGreaterThan(0);
  });

  it("lists a person's memberships and a workspace's members, owner first", async () => {
    const provider = createMockProvider();
    expect((await provider.workspaces.listForUser("usr_demo_adam")).map((entry) => [entry.workspace.id, entry.role])).toEqual([["usr_demo_adam", "owner"], [NORTHLIGHT, "admin"]]);
    const members = await provider.workspaces.listMembers(NORTHLIGHT);
    expect(members[0]).toMatchObject({ user_id: "usr_demo_ines", role: "owner", email: "ines@example.test" });
    expect((await provider.workspaces.get(NORTHLIGHT))?.member_count).toBe(members.length);
  });

  it("opens a workspace of their own for anyone, once, whoever invited them", async () => {
    const { workspaces } = createMockProvider();
    const [own, ...others] = await workspaces.openFor({ id: "usr_new_ola", name: "Ola Berg", email: "ola@example.test" });
    expect(own).toMatchObject({ role: "owner", workspace: { id: "usr_new_ola", name: "Ola Berg", paid_by: "customer", member_count: 1 } });
    expect(others).toEqual([]);
    const { token } = await workspaces.invite(NORTHLIGHT, { email: null, role: "member", invitedBy: "usr_demo_ines" });
    await workspaces.acceptInvitation(token, "usr_new_ola");
    expect((await workspaces.openFor({ id: "usr_new_ola", name: "Ola Berg", email: null })).map((entry) => entry.workspace.id)).toEqual(["usr_new_ola", NORTHLIGHT]);
    // The sample person who runs the instance has been in the team's for longer, so they start there, with their own beside it.
    expect((await workspaces.openFor({ id: "usr_demo_sam", name: "Sam Whitfield", email: null }))[0]?.workspace.id).toBe("wsp_company");
  });

  it("knows someone first seen through a key by their address once they come in", async () => {
    const { workspaces } = createMockProvider();
    await workspaces.openFor({ id: "usr_new_kit", name: "API key", email: null });
    await workspaces.openFor({ id: "usr_new_kit", name: "Kit Moss", email: "kit@example.test" });
    const { token } = await workspaces.invite(NORTHLIGHT, { email: "kit@example.test", role: "member", invitedBy: "usr_demo_ines" });
    await workspaces.acceptInvitation(token, "usr_new_kit");
    expect((await workspaces.listMembers(NORTHLIGHT)).find((entry) => entry.user_id === "usr_new_kit")).toMatchObject({ name: "Kit Moss", email: "kit@example.test" });
  });

  it("a link for nobody in particular works once, and one with an address only for that address", async () => {
    const { workspaces } = createMockProvider();
    const open = await workspaces.invite(NORTHLIGHT, { email: null, role: "member", invitedBy: "usr_demo_ines" });
    expect((await workspaces.invite(NORTHLIGHT, { email: null, role: "member", invitedBy: "usr_demo_ines" })).token).not.toBe(open.token);
    await workspaces.acceptInvitation(open.token, "usr_demo_sam");
    await expect(workspaces.acceptInvitation(open.token, "usr_demo_sam")).rejects.toThrow();
    const named = await workspaces.invite("wsp_harbour", { email: "ines@example.test", role: "member", invitedBy: "usr_demo_sam" });
    await expect(workspaces.acceptInvitation(named.token, "usr_demo_tomas")).rejects.toThrow("This invitation is for ines@example.test");
  });

  it("a new workspace has its owner as the only member and an empty budget", async () => {
    const provider = createMockProvider();
    const workspace = await provider.workspaces.create({ name: "  Tide   Pool ", ownerId: "usr_demo_adam" });
    expect(workspace).toMatchObject({ name: "Tide Pool", owner_id: "usr_demo_adam", member_count: 1, status: "active" });
    expect(await provider.budgets.getAllocation(workspace.id)).toMatchObject({ available: usd("0.00"), status: "active" });
    expect(await provider.plans.getUserPlan(workspace.id)).toBeNull();
    await expect(provider.workspaces.create({ name: "x", ownerId: "usr_demo_adam" })).rejects.toThrow();
  });

  it("invites by email, renews a waiting invitation, and joins with the invited role", async () => {
    const provider = createMockProvider();
    const first = await provider.workspaces.invite(NORTHLIGHT, { email: " Sam@Example.test ", role: "member", invitedBy: "usr_demo_adam" });
    expect(first).toMatchObject({ email: "sam@example.test", status: "pending", invited_by_name: "Jo Rivera", workspace_name: "Northlight Studio" });
    const again = await provider.workspaces.invite(NORTHLIGHT, { email: "sam@example.test", role: "admin", invitedBy: "usr_demo_ines" });
    expect(again).toMatchObject({ id: first.id, token: first.token, role: "admin" });
    expect((await provider.workspaces.listInvitationsForUser("usr_demo_sam")).map((entry) => entry.id)).toEqual([first.id]);

    expect(await provider.workspaces.acceptInvitation(first.token, "usr_demo_sam")).toMatchObject({ role: "admin", workspace: { id: NORTHLIGHT } });
    expect((await provider.workspaces.listMembers(NORTHLIGHT)).find((entry) => entry.user_id === "usr_demo_sam")?.role).toBe("admin");
    expect((await provider.workspaces.listInvitations(NORTHLIGHT)).some((entry) => entry.id === first.id)).toBe(false);
    await expect(provider.workspaces.acceptInvitation(first.token, "usr_demo_sam")).rejects.toThrow();
  });

  it("refuses an invitation to a member, a bad address, and an invitation as owner", async () => {
    const { workspaces } = createMockProvider();
    await expect(workspaces.invite(NORTHLIGHT, { email: "priya@example.test", role: "member", invitedBy: "usr_demo_adam" })).rejects.toThrow("already a member");
    await expect(workspaces.invite(NORTHLIGHT, { email: "not an address", role: "member", invitedBy: "usr_demo_adam" })).rejects.toThrow();
    await expect(workspaces.invite(NORTHLIGHT, { email: "new@example.test", role: "owner" as "admin", invitedBy: "usr_demo_adam" })).rejects.toThrow();
  });

  it("a cancelled, declined or expired invitation can't be accepted", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-23T12:00:00Z") });
    try {
      const { workspaces } = createMockProvider();
      const cancelled = await workspaces.invite(NORTHLIGHT, { email: "a@example.test", role: "member", invitedBy: "usr_demo_adam" });
      await workspaces.revokeInvitation(cancelled.id);
      await expect(workspaces.acceptInvitation(cancelled.token, "usr_demo_sam")).rejects.toThrow();
      const declined = await workspaces.invite(NORTHLIGHT, { email: "b@example.test", role: "member", invitedBy: "usr_demo_adam" });
      await workspaces.declineInvitation(declined.token);
      expect((await workspaces.getInvitation(declined.token))?.status).toBe("declined");
      const old = await workspaces.invite(NORTHLIGHT, { email: "c@example.test", role: "member", invitedBy: "usr_demo_adam" });
      vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
      expect((await workspaces.getInvitation(old.token))?.status).toBe("expired");
      await expect(workspaces.acceptInvitation(old.token, "usr_demo_sam")).rejects.toThrow();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps exactly one owner: no demoting, no removing, only transferring", async () => {
    const { workspaces } = createMockProvider();
    await expect(workspaces.setMemberRole(NORTHLIGHT, "usr_demo_ines", "member")).rejects.toThrow();
    await expect(workspaces.removeMember(NORTHLIGHT, "usr_demo_ines")).rejects.toThrow();
    await expect(workspaces.transferOwnership(NORTHLIGHT, "usr_demo_sam")).rejects.toThrow();
    expect(await workspaces.transferOwnership(NORTHLIGHT, "usr_demo_adam")).toMatchObject({ owner_id: "usr_demo_adam" });
    const roles = Object.fromEntries((await workspaces.listMembers(NORTHLIGHT)).map((entry) => [entry.user_id, entry.role]));
    expect(roles).toMatchObject({ usr_demo_adam: "owner", usr_demo_ines: "admin" });
    expect(Object.values(roles).filter((role) => role === "owner")).toHaveLength(1);
  });

  it("gives the company's workspace several owners, from the Team, and hands it on when one goes", async () => {
    const { workspaces } = createMockProvider();
    await expect(workspaces.seat(NORTHLIGHT, { id: "usr_demo_priya", name: "Priya Raman" }, "admin")).rejects.toThrow();
    await expect(workspaces.removeMember("wsp_company", "usr_demo_sam")).rejects.toThrow();
    expect(await workspaces.seat("wsp_company", { id: "usr_demo_priya", name: "Priya Raman" }, "owner")).toMatchObject({ role: "owner" });
    await workspaces.seat("wsp_company", { id: "usr_new", name: "Noor" }, "admin");
    expect((await workspaces.listMembers("wsp_company")).map(({ user_id, role }) => [user_id, role])).toEqual([["usr_demo_priya", "owner"], ["usr_demo_sam", "owner"], ["usr_new", "admin"]]);
    await workspaces.removeMember("wsp_company", "usr_demo_sam");
    expect(await workspaces.get("wsp_company")).toMatchObject({ owner_id: "usr_demo_priya", member_count: 2 });
  });

  it("changes a role and removes a member", async () => {
    const { workspaces } = createMockProvider();
    expect(await workspaces.setMemberRole(NORTHLIGHT, "usr_demo_priya", "admin")).toMatchObject({ role: "admin" });
    await workspaces.removeMember(NORTHLIGHT, "usr_demo_priya");
    expect((await workspaces.listForUser("usr_demo_priya")).map((entry) => entry.workspace.id)).toEqual(["usr_demo_priya", "wsp_harbour", "wsp_company"]);
  });

  it("pausing a workspace pauses its allocation and leaves its members' own accounts alone", async () => {
    const provider = createMockProvider();
    expect(await provider.workspaces.setStatus(NORTHLIGHT, "paused")).toMatchObject({ status: "paused" });
    expect((await provider.budgets.getAllocation(NORTHLIGHT))?.status).toBe("paused");
    expect((await provider.budgets.getAllocation("usr_demo_ines"))?.status).toBe("active");
    expect((await provider.identity.getUser("usr_demo_ines"))?.status).toBe("active");
  });

  it("breaks usage down by member and by key, and the rows add up", async () => {
    const { usage } = createMockProvider();
    const rows = await usage.getUsageByMember(NORTHLIGHT);
    const summary = await usage.getUsageSummary({ userId: NORTHLIGHT });
    expect(rows.reduce((total, row) => total + row.credits, 0)).toBe(summary.credits);
    expect(rows.reduce((total, row) => total + row.jobs, 0)).toBe(summary.jobs);
    expect(rows.every((row) => (row.member_id === null) !== (row.key_id === null))).toBe(true);
    expect(rows.some((row) => row.key_id === "key_northlight_render")).toBe(true);
    const adam = await usage.getUsageSummary({ userId: NORTHLIGHT, memberId: "usr_demo_adam" });
    expect(adam.credits).toBe(rows.find((row) => row.member_id === "usr_demo_adam")?.credits);
  });

  it("an owner's account can't be deleted until the workspace is handed on", async () => {
    const provider = createMockProvider();
    await expect(provider.identity.deleteUser("usr_demo_ines")).rejects.toThrow();
    await provider.identity.deleteUser("usr_demo_priya");
    expect((await provider.workspaces.listMembers(NORTHLIGHT)).some((entry) => entry.user_id === "usr_demo_priya")).toBe(false);
  });
});

describe("batteries provider", () => {
  const provider = () => createBatteriesProvider({ url: "http://engine.test", reader: "reader", admin: "admin" });

  describe("paying by card", () => {
    const cards = () => createBatteriesProvider({ url: "http://engine.test", reader: "reader", admin: "admin", clearinghouse: "clearinghouse", cardsUrl: "http://cards.test" });
    const answering = (status: number, body: unknown) => {
      const fetchMock = vi.fn(async (_url: URL | string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
      vi.stubGlobal("fetch", fetchMock);
      return fetchMock;
    };

    it("is offered only where the clearinghouse takes cards", async () => {
      expect(cards().features.fund_by_card).toBe(true);
      expect(provider().features.fund_by_card).toBe(false);
      await expect(provider().cards.limits()).rejects.toBeInstanceOf(UnsupportedByProvider);
    });

    it("gives the card service the reader token, and never one that can change anything", async () => {
      const fetchMock = answering(201, { id: "cs_test_1", url: "https://checkout.test/1" });
      expect(await cards().cards.start({ amount: usd("50.00"), returnUrl: "https://acme.test/console/funding", requestRef: "press-0001" })).toEqual({ id: "cs_test_1", url: "https://checkout.test/1" });
      const [url, init] = fetchMock.mock.calls[0]!;
      expect(String(url)).toBe("http://cards.test/v1/card-payments");
      expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer reader");
      expect(JSON.parse(String(init?.body))).toEqual({ amount: usd("50.00"), return_url: "https://acme.test/console/funding", request_ref: "press-0001" });
    });

    it("knows no payment for an id nobody has, or one that isn't an id", async () => {
      const fetchMock = answering(404, { code: "not_found" });
      expect(await cards().cards.read("cs_test_1")).toBeNull();
      expect(await cards().cards.read("../../healthz")).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("says why it was refused by a code, and that nothing answered by having none", async () => {
      answering(422, { code: "amount_out_of_range", error: "words of its own" });
      await expect(cards().cards.start({ amount: usd("1.00"), returnUrl: "https://acme.test", requestRef: "press-0001" })).rejects.toMatchObject({ status: 422, code: "amount_out_of_range" });
      vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))));
      await expect(cards().cards.read("cs_test_1")).rejects.toMatchObject({ status: null, code: null });
    });
  });

  it("says what it cannot do", async () => {
    expect(provider().features).toMatchObject({ grants: true, plans: false, users: false, workspaces: false });
    expect(await provider().workspaces.listForUser("actor-1")).toEqual([]);
    await expect(provider().workspaces.create({ name: "Team", ownerId: "actor-1" })).rejects.toBeInstanceOf(UnsupportedByProvider);
    await expect(provider().identity.listUsers()).rejects.toBeInstanceOf(UnsupportedByProvider);
    expect(await provider().plans.listPlans()).toEqual([]);
    await expect(provider().plans.createCreditPack({ credits: 1000, price: usd("10.00"), popular: false, active: true })).rejects.toBeInstanceOf(UnsupportedByProvider);
  });

  it("reads an allocation with the reader token, never the admin token", async () => {
    const fetchMock = vi.fn(async (_url: URL | string, _init?: RequestInit) =>
      new Response(
        JSON.stringify({ allocation_id: "alc_1", status: "active", granted: usd("50"), spent: usd("25.2"), available: usd("24.8") }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const allocation = await provider().budgets.getAllocation("actor-1");
    expect(allocation).toMatchObject({ id: "alc_1", status: "active", available: usd("24.8") });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("http://engine.test/v1/allowance?actor_id=actor-1");
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer reader");
  });

  it("returns null for an actor without an allocation", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    expect(await provider().budgets.getAllocation("nobody")).toBeNull();
  });

  it("knows someone by their allocation, since it keeps no users, and asks with the reader token", async () => {
    const fetchMock = vi.fn(async (url: URL | string, _init?: RequestInit) =>
      String(url).endsWith("actor_id=actor-1") ? new Response(JSON.stringify({ allocation_id: "alc_1", status: "active", granted: usd("50") }), { status: 200 }) : new Response("{}", { status: 404 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    expect(await provider().identity.isKnown("actor-1")).toBe(true);
    expect(await provider().identity.isKnown("nobody")).toBe(false);
    expect(fetchMock.mock.calls.map(([, init]) => (init?.headers as Record<string, string>).Authorization)).toEqual(["Bearer reader", "Bearer reader"]);
  });

  const tenantGrant = { tenant_id: "tenant_1", name: "Pilot", status: "active", total: usd("100"), unallocated: usd("59.5"), spent: usd("12.25"), allocated_unspent: usd("28.25") };

  it("uses the admin token and an operation_ref to give someone an allowance, from the tenant's one grant", async () => {
    const fetchMock = vi.fn(async (_url: URL | string, _init?: RequestInit) =>
      new Response(JSON.stringify({ allocation_id: "alc_1", status: "active", granted: usd("2"), spent: usd("0"), available: usd("2") }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await provider().budgets.provisionAllocation({ userId: "actor-1", grantId: "tenant_1", amount: usd("2") });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("http://engine.test/v1/clearinghouse/actors/actor-1/allocation");
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer admin");
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({ amount: { amount: "2", currency: "USD" } });
    expect(body.operation_ref).toBeTruthy();
    // The engine refuses a field it does not know, and the route names no grant.
    expect(body.grant_id).toBeUndefined();
  });

  it("lists the tenant's one grant with the reader token, and adds up what is allocated", async () => {
    const fetchMock = vi.fn(async (_url: URL | string, _init?: RequestInit) => new Response(JSON.stringify(tenantGrant), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await provider().budgets.listGrants()).toEqual([
      { id: "tenant_1", label: "Pilot", funded: usd("100"), allocated: usd("40.50"), spent: usd("12.25"), created_at: null },
    ]);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("http://engine.test/v1/clearinghouse/grant");
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer reader");
  });

  it("cannot make a second grant, and tops one up only with a clearinghouse admin token", async () => {
    const fetchMock = vi.fn(async (url: URL | string, _init?: RequestInit) =>
      String(url).endsWith("/top-up") ? new Response(null, { status: 204 }) : new Response(JSON.stringify(tenantGrant), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(provider().budgets.createGrant({ label: "Second", amount: usd("10") })).rejects.toBeInstanceOf(UnsupportedByProvider);
    await expect(provider().budgets.fundGrant("tenant_1", usd("10"), "ref-1")).rejects.toBeInstanceOf(UnsupportedByProvider);
    expect(fetchMock).not.toHaveBeenCalled();

    const withKey = createBatteriesProvider({ url: "http://engine.test", reader: "reader", admin: "admin", clearinghouse: "clearinghouse" });
    expect((await withKey.budgets.fundGrant("tenant_1", usd("10"), "ref-1")).id).toBe("tenant_1");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("http://engine.test/v1/clearinghouse/tenants/tenant_1/grant/top-up");
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer clearinghouse");
    expect(JSON.parse(String(init?.body)).operation_ref).toBe("ref-1");
  });

  /** An engine that adds each reference once, and can lose the answer to the first try. */
  const ledger = (first: "lost" | "busy" | 502 | "unread") => {
    const refs = new Set<string>();
    let total = 2;
    let tries = 0;
    let reads = 0;
    const fetchMock = vi.fn(async (_url: URL | string, init?: RequestInit) => {
      const allowance = () => new Response(JSON.stringify({ allocation_id: "alc_1", status: "active", granted: usd(String(total)), spent: usd("0"), available: usd(String(total)) }), { status: 200 });
      if (init?.method !== "POST") return ++reads === 1 && first === "unread" ? new Response("{}", { status: 500 }) : allowance();
      const body = JSON.parse(String(init.body)) as { operation_ref: string; amount: { amount: string } };
      if (++tries === 1 && first === "busy") return new Response(JSON.stringify({ error: "busy", code: "operation_in_progress" }), { status: 409 });
      if (!refs.has(body.operation_ref)) total += Number(body.amount.amount);
      refs.add(body.operation_ref);
      if (tries === 1 && first === "lost") throw new DOMException("The operation timed out.", "TimeoutError");
      if (tries === 1 && first === 502) return new Response("bad gateway", { status: 502 });
      return new Response(null, { status: 204 });
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };

  it.each(["lost", "busy", 502, "unread"] as const)("adds a top-up once when it is tried again after an answer nobody can read (%s)", async (first) => {
    const fetchMock = ledger(first);
    await expect(provider().budgets.topUpAllocation("actor-1", usd("5"), "ref-5")).rejects.toMatchObject({ name: "OutcomeUnknown", operationRef: "ref-5" });
    expect((await provider().budgets.topUpAllocation("actor-1", usd("5"), "ref-5")).granted).toEqual(usd("7"));
    const sent = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([, init]) => JSON.parse(String(init?.body)).operation_ref);
    expect(sent).toEqual(["ref-5", "ref-5"]);
  });

  it("a refusal is known to have added nothing, and keeps the engine's code for it", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "used", code: "operation_conflict" }), { status: 409 })));
    await expect(provider().budgets.topUpAllocation("actor-1", usd("5"), "ref-5")).rejects.toMatchObject({ name: "EngineError", status: 409, code: "operation_conflict" });
  });

  it("gives the engine longer than the engine gives the provider", async () => {
    ledger("unread");
    const timeout = vi.spyOn(AbortSignal, "timeout");
    await provider().budgets.topUpAllocation("actor-1", usd("5"), "ref-5").catch((error: unknown) => expect(error).toBeInstanceOf(OutcomeUnknown));
    expect(timeout.mock.calls[0]![0]).toBeGreaterThan(30_000);
    timeout.mockRestore();
  });
});
