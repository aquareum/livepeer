import { afterEach, describe, expect, it, vi } from "vitest";

import { OPERATOR_DATA_SOURCES, createApiKeys, creditsFor, createMockProvider, createOperatorClient, createPersonInvitations, memoryApiKeyStore, memoryCapabilityStore, memoryPersonInvitationStore, wasCancelled } from "../index";

afterEach(() => vi.unstubAllGlobals());

const pricing = { creditsPerUsd: 100, default: 1.3 };
const mockClient = () => createOperatorClient({ provider: createMockProvider(), env: { MOCK_ONLY: "1" }, pricing });

describe("operator client, token use", () => {
  const engine = { url: "http://engine.test", reader: "reader-token", admin: "admin-token" };
  const respond = (body: unknown) => vi.fn(async (_url: URL | string, _init?: RequestInit) => new Response(JSON.stringify(body), { status: 200 }));
  const auth = (mock: ReturnType<typeof respond>, call = 0) => (mock.mock.calls[call]?.[1]?.headers as Record<string, string>).Authorization;

  it("reads with the reader token, never the admin token", async () => {
    const fetchMock = respond([]);
    vi.stubGlobal("fetch", fetchMock);
    const client = createOperatorClient({ engine, provider: createMockProvider(), env: {}, pricing });
    await client.listJobs();
    await client.listActors();
    await client.listAccessKeys();
    for (let call = 0; call < 3; call += 1) expect(auth(fetchMock, call)).toBe("Bearer reader-token");
    expect(fetchMock.mock.calls.map((call) => String(call[0]))).toEqual([
      "http://engine.test/v1/jobs?limit=50",
      "http://engine.test/v1/clearinghouse/actors",
      "http://engine.test/v1/keys",
    ]);
  });

  it("writes with the admin token and an operation_ref, naming the tenant it read with the reader token", async () => {
    const fetchMock = vi.fn(async (url: URL | string, _init?: RequestInit) =>
      new Response(JSON.stringify(String(url).endsWith("/v1/clearinghouse/grant") ? { tenant_id: "tenant_1" } : { key: { key_id: "k1" }, token: "lpk_x", replayed: false }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const client = createOperatorClient({ engine, provider: createMockProvider(), env: {}, pricing });
    const issued = await client.issueAccessKey({ actor_id: "a1", label: "CI", kind: "actor" });
    expect(issued.source).toBe("live");
    const [grantRead, write] = fetchMock.mock.calls;
    expect(String(grantRead?.[0])).toBe("http://engine.test/v1/clearinghouse/grant");
    expect((grantRead?.[1]?.headers as Record<string, string>).Authorization).toBe("Bearer reader-token");
    expect(String(write?.[0])).toBe("http://engine.test/v1/keys");
    expect((write?.[1]?.headers as Record<string, string>).Authorization).toBe("Bearer admin-token");
    expect(JSON.parse(String(write?.[1]?.body))).toMatchObject({ actor_id: "a1", kind: "actor", tenant_id: "tenant_1" });
    expect(JSON.parse(String(write?.[1]?.body)).operation_ref).toBeTruthy();
  });

  it("issues a read-only key at the tenant's own route, which names no tenant", async () => {
    const fetchMock = respond({ key: { key_id: "k2" }, token: "lpk_y", replayed: false });
    vi.stubGlobal("fetch", fetchMock);
    const client = createOperatorClient({ engine, provider: createMockProvider(), env: {}, pricing });
    await client.issueAccessKey({ actor_id: "dashboard", label: "Dashboard", kind: "auditor" });
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("http://engine.test/v1/clearinghouse/keys");
    expect(auth(fetchMock)).toBe("Bearer admin-token");
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)).tenant_id).toBeUndefined();
  });

  it("counts what was paid for unconfirmed work as a cost", async () => {
    const fees = (usd: string) => ({ fee_eth: "0", fee_usd: usd, row_count: 1 });
    const summary = { start: "", end: "", by_class: { delivered: fees("0.10"), failed_after_payment: fees("0.02"), uncertain: fees("0.03"), pending: fees("0") }, jobs_with_cost: 3, jobs_pending: 0, by_app: {} };
    vi.stubGlobal("fetch", vi.fn(async (url: URL | string) => new Response(JSON.stringify(String(url).includes("/v1/costs/summary") ? summary : []), { status: 200 })));
    const client = createOperatorClient({ engine, provider: createMockProvider(), env: {}, pricing });
    const { data } = await client.getOverview();
    expect(data.wholesale_usd).toBeCloseTo(0.15, 6);
    expect(data.margin_usd).toBeCloseTo(0.13 - 0.15, 6);
  });

  it("draws each day from the engine's own costs, with no gap or overlap between days", async () => {
    const fees = (usd: string) => ({ fee_eth: "0", fee_usd: usd, row_count: 1 });
    const windows: Array<{ start: string; end: string }> = [];
    const job = { id: "j1", app: "text-to-video", state: "succeeded", actor_id: "a1", attempts: [], created_at: new Date(Date.now() - 3 * 24 * 3600_000).toISOString() };
    vi.stubGlobal("fetch", vi.fn(async (url: URL | string) => {
      const at = new URL(String(url));
      if (!at.pathname.endsWith("/v1/costs/summary")) return new Response(JSON.stringify([job]), { status: 200 });
      const start = at.searchParams.get("start") as string;
      windows.push({ start, end: at.searchParams.get("end") as string });
      const by_class = { delivered: fees("0.01"), failed_after_payment: fees("0.004"), uncertain: fees("0"), pending: fees("0") };
      return new Response(JSON.stringify({ start, end: "", by_class, jobs_with_cost: 1, jobs_pending: 0, by_app: {} }), { status: 200 });
    }));
    const client = createOperatorClient({ engine, provider: createMockProvider(), env: {}, pricing });
    const { data } = await client.getOverview();
    expect(data.series).toHaveLength(14);
    // The job is a capability the samples price, so a day worked out from samples would differ.
    for (const day of data.series) {
      expect(day.wholesale_usd).toBeCloseTo(0.014, 6);
      expect(day.revenue_usd).toBeCloseTo(0.013, 6);
    }
    const ordered = [...windows].sort((a, b) => a.start.localeCompare(b.start));
    ordered.slice(1).forEach((window, index) => expect(window.start).toBe(ordered[index]!.end));
    for (const window of ordered) expect(new Date(window.start).getHours()).toBe(0);
    expect(new Set(data.series.map((day) => day.day)).size).toBe(14);
  });

  it("starts today's money at midnight, like today's jobs, and reads one day when one is asked for", async () => {
    const windows: string[] = [];
    const fees = { fee_eth: "0", fee_usd: "0", row_count: 0 };
    vi.stubGlobal("fetch", vi.fn(async (url: URL | string) => {
      const at = new URL(String(url));
      if (!at.pathname.endsWith("/v1/costs/summary")) return new Response("[]", { status: 200 });
      windows.push(at.searchParams.get("start") as string);
      return new Response(JSON.stringify({ start: "", end: "", by_class: { delivered: fees, failed_after_payment: fees, uncertain: fees, pending: fees }, jobs_with_cost: 0, jobs_pending: 0, by_app: {} }), { status: 200 });
    }));
    const client = createOperatorClient({ engine, provider: createMockProvider(), env: {}, pricing });
    expect((await client.getOverview(1)).data.series).toHaveLength(1);
    expect(windows).toEqual([new Date(new Date().setHours(0, 0, 0, 0)).toISOString()]);
  });

  it("reads the money of a range a step at a time where the reader is, with the same time before it", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-27T03:30:00Z"), toFake: ["Date"] });
    const fees = (usd: string) => ({ fee_eth: "0", fee_usd: usd, row_count: 1 });
    const windows: Array<[string, string]> = [];
    let [reading, most] = [0, 0];
    vi.stubGlobal("fetch", vi.fn(async (url: URL | string) => {
      const at = new URL(String(url));
      windows.push([at.searchParams.get("start") as string, at.searchParams.get("end") as string]);
      most = Math.max(most, ++reading);
      await new Promise((resolve) => setTimeout(resolve, 1));
      reading -= 1;
      return new Response(JSON.stringify({ start: "", end: "", by_class: { delivered: fees("0.10"), failed_after_payment: fees("0.02"), uncertain: fees("0"), pending: fees("0") }, jobs_with_cost: 1, jobs_pending: 0, by_app: {} }), { status: 200 });
    }));
    const client = createOperatorClient({ engine, provider: createMockProvider(), env: {}, pricing, timeZone: "America/New_York" });
    const { data: today } = await client.getMoneySeries("today");
    // It is half past ten in the evening there: 23 hours have begun, and one is still to come.
    expect(today.steps).toHaveLength(24);
    expect(today.steps.filter(({ later }) => later).map(({ at }) => at)).toEqual(["2026-12-27T04:00:00.000Z"]);
    expect(today.steps.at(-1)).toMatchObject({ revenue_usd: 0, wholesale_usd: 0 });
    expect(today.steps[0]!.revenue_usd).toBeCloseTo(0.13, 6);
    expect(today.steps[0]!.wholesale_usd).toBeCloseTo(0.12, 6);
    expect(windows).toHaveLength(24);
    expect(windows).toContainEqual(["2026-12-25T05:00:00.000Z", "2026-12-26T03:30:00.000Z"]);
    expect(windows).toContainEqual(["2026-12-26T05:00:00.000Z", "2026-12-26T06:00:00.000Z"]);
    expect(today.before?.wholesale_usd).toBeCloseTo(0.12, 6);
    const { data: month } = await client.getMoneySeries("month");
    expect([month.time_zone, month.steps.length, month.steps[0]!.at]).toEqual(["America/New_York", 30, "2026-11-27T05:00:00.000Z"]);
    expect(most).toBeLessThanOrEqual(8);
    vi.useRealTimers();
  });

  it("compares with nothing where nothing was paid for before", async () => {
    const fees = { fee_eth: "0", fee_usd: "0", row_count: 0 };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ start: "", end: "", by_class: { delivered: fees, failed_after_payment: fees, uncertain: fees, pending: fees }, jobs_with_cost: 0, jobs_pending: 0, by_app: {} }), { status: 200 })));
    const client = createOperatorClient({ engine, provider: createMockProvider(), env: {}, pricing });
    expect((await client.getMoneySeries("year")).data.before).toBeNull();
  });

  it("makes no engine call in mock-only mode", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const client = createOperatorClient({ engine, provider: createMockProvider(), env: { MOCK_ONLY: "1" }, pricing });
    expect((await client.listJobs()).source).toBe("mock");
    expect((await client.getEngineHealth()).source).toBe("mock");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("operator client, mock data", () => {
  it("mock jobs have the engine's shape", async () => {
    const [job] = (await mockClient().listJobs(5)).data;
    expect(Object.keys(job!).sort()).toEqual(
      ["actor_id", "app", "attempts", "capability", "category", "completed_at", "created_at", "failure", "id", "mode", "model", "operation_ref", "recovery", "result", "started_at", "state", "tenant_id"],
    );
  });

  it("overview margin is revenue minus wholesale cost", async () => {
    const { data } = await mockClient().getOverview();
    expect(data.margin_usd).toBeCloseTo(data.revenue_usd - data.wholesale_usd, 6);
    expect(data.revenue_estimated).toBe(true);
    expect(data.series).toHaveLength(14);
  });

  it("ends the chart on today’s figures, so it never disagrees with the cards", async () => {
    const { data } = await mockClient().getOverview();
    expect(data.series.at(-1)).toMatchObject({ revenue_usd: data.revenue_usd, wholesale_usd: data.wholesale_usd });
  });

  it("derives compute operators from the jobs they served and can block one", async () => {
    const client = mockClient();
    const operators = (await client.listComputeOperators()).data;
    expect(operators.length).toBeGreaterThan(0);
    expect(operators.reduce((total, entry) => total + entry.jobs, 0)).toBe((await client.listJobs(200)).data.reduce((total, job) => total + job.attempts.length, 0));
    await client.setComputeOperatorBlocked(operators[0]!.orchestrator_url, true);
    expect((await client.listComputeOperators()).data[0]?.status).toBe("blocked");
  });

  it("says how one model has done from the same jobs", async () => {
    const client = mockClient();
    const jobs = (await client.listJobs(200)).data;
    const app = jobs.find((job) => job.state === "succeeded")!.app;
    const { data: record } = await client.getModelRecord(app);
    const ended = jobs.filter((job) => job.app === app && job.completed_at !== null && !wasCancelled(job));
    expect(record).toMatchObject({ looked_through: jobs.length, jobs: ended.length, succeeded: ended.filter((job) => job.state === "succeeded").length });
    expect(record.median_run_ms).toBeGreaterThan(0);
    expect(record.operators.every((operator) => operator.apps.join() === app)).toBe(true);
    // One nothing has run has no record, rather than a perfect or a failing one.
    expect((await client.getModelRecord("never-run")).data).toEqual({ looked_through: jobs.length, jobs: 0, succeeded: 0, median_run_ms: null, operators: [] });
  });

  it("refunds a paid payment once", async () => {
    const client = mockClient();
    const paid = (await client.listPayments()).data.find((payment) => payment.status === "paid")!;
    expect((await client.refundPayment(paid.id)).data?.status).toBe("refunded");
    expect((await client.refundPayment(paid.id)).data).toBeNull();
  });

  it("suspending a user pauses their allocation at the provider", async () => {
    const client = mockClient();
    await client.setActorStatus("usr_demo_adam", "paused");
    expect((await client.provider.budgets.getAllocation("usr_demo_adam"))?.status).toBe("paused");
    // The list of accounts says so too, as the engine's does, and stops saying so once they are resumed.
    const status = async () => (await client.listActors()).data.find((actor) => actor.actor_id === "usr_demo_adam")?.allocation?.status;
    expect(await status()).toBe("paused");
    await client.setActorStatus("usr_demo_adam", "active");
    expect(await status()).toBe("active");
  });

  it("stores a capability's enabled state, markup and surface override", async () => {
    const client = mockClient();
    expect((await client.getCapabilitySetting("music")).data).toEqual({ app: "music", enabled: true, markup: null });
    const updated = (await client.updateCapabilitySetting("music", { enabled: false, markup: 1.5 })).data;
    expect(updated).toMatchObject({ enabled: false, markup: 1.5 });
  });

  it("keeps capability settings in the store users are served and priced from", async () => {
    const capabilities = memoryCapabilityStore({ chat: { markup: 2 } });
    const client = createOperatorClient({ provider: createMockProvider(), env: { MOCK_ONLY: "1" }, pricing, capabilities });
    expect((await client.getCapabilitySetting("chat")).data.markup).toBe(2);
    await client.updateCapabilitySetting("text-to-video", { markup: 1.5, enabled: false });
    expect(capabilities.read("text-to-video")).toEqual({ enabled: false, markup: 1.5 });
    await client.updateCapabilitySetting("chat", { markup: null });
    expect(capabilities.read("chat").markup).toBeNull();
    await expect(client.updateCapabilitySetting("chat", { markup: 0.5 })).rejects.toThrow();
    // Resetting forgets what was changed here, and nothing the store started with.
    expect((await client.resetCapabilitySettings()).data).toBe(true);
    expect(capabilities.read("text-to-video")).toEqual({ enabled: true, markup: null });
    expect(capabilities.read("chat").markup).toBe(2);
  });

  it("holds what is set for a model for every size of it, in place of what a size had", async () => {
    const capabilities = memoryCapabilityStore();
    await capabilities.write("x/kling--480p5s", { markup: 3, enabled: false });
    await capabilities.write("x/kling", { markup: 2 });
    expect(capabilities.read("x/kling--480p5s")).toEqual({ enabled: false, markup: 2 });
    expect(capabilities.read("x/kling--720p5s")).toEqual({ enabled: true, markup: 2 });
    await capabilities.write("x/kling", { enabled: true });
    expect(capabilities.read("x/kling--480p5s").enabled).toBe(true);
    expect(creditsFor(1, "x/kling--720p5s", { creditsPerUsd: 100, default: 1.3, perApp: { "x/kling": 2 } })).toBe(200);
  });

  it("lists workspaces with their owner, plan and budget", async () => {
    const { data } = await mockClient().listWorkspaces();
    expect(data.map((workspace) => workspace.name)).toEqual(expect.arrayContaining(["My team", "Harbour Films", "Northlight Studio"]));
    expect(data.find((workspace) => workspace.id === "wsp_northlight")).toMatchObject({ owner_name: "Inés Castellanos", member_count: 4, plan: "Studio", budget: 600, remaining: 366.6, status: "active" });
  });

  it("leaves out what someone was given when they arrived until they share it, and keeps one they made", async () => {
    const client = mockClient();
    const { workspaces } = client.provider;
    const listed = async () => (await client.listWorkspaces()).data.map(({ id }) => id);
    expect(await listed()).not.toContain("usr_demo_adam");
    const made = await workspaces.create({ name: "Side project", ownerId: "usr_demo_adam" });
    expect(await listed()).toContain(made.id);
    const { token } = await workspaces.invite("usr_demo_adam", { email: null, role: "member", invitedBy: "usr_demo_adam" });
    await workspaces.acceptInvitation(token, "usr_demo_ines");
    expect(await listed()).toContain("usr_demo_adam");
    await workspaces.removeMember("usr_demo_adam", "usr_demo_ines");
  });

  it("shows a workspace's members with their usage, and never an invitation's link", async () => {
    const { data } = await mockClient().getWorkspace("wsp_northlight");
    expect(data?.members.map((member) => member.role)).toEqual(["owner", "admin", "member", "member"]);
    expect(data?.members.every((member) => member.jobs > 0)).toBe(true);
    expect(data?.invitations.map((invitation) => invitation.email)).toEqual(["lena@example.test"]);
    expect(data?.invitations.some((invitation) => "token" in invitation)).toBe(false);
    expect(data?.other_usage).toMatchObject([{ kind: "key", id: "key_northlight_render" }]);
    expect((await mockClient().getWorkspace("wsp_nope")).data).toBeNull();
  });

  it("lists the company's workspace first, and finds a workspace by the people in it", async () => {
    const client = mockClient();
    expect((await client.listWorkspaces()).data[0]).toMatchObject({ id: "wsp_company", paid_by: "instance" });
    expect((await client.listWorkspaces("ines@example.test")).data.map(({ id }) => id).sort()).toEqual(["wsp_northlight"]);
    expect((await client.listPeopleApiKeys("wsp_company")).data.map(({ id, user_id }) => [id, user_id]).sort()).toEqual([["key_edit_suite", "usr_demo_sam"], ["key_trailer_script", "usr_demo_priya"]]);
  });

  it("suspending a workspace pauses its allocation and leaves its members alone", async () => {
    const client = mockClient();
    expect((await client.setWorkspaceStatus("wsp_northlight", "paused")).data.status).toBe("paused");
    expect((await client.provider.budgets.getAllocation("wsp_northlight"))?.status).toBe("paused");
    expect((await client.provider.identity.getUser("usr_demo_ines"))?.status).toBe("active");
    expect((await client.setWorkspaceStatus("wsp_northlight", "active")).data.status).toBe("active");
  });
});

describe("the API keys people made, for an operator", () => {
  const kept = () => createApiKeys({ store: memoryApiKeyStore(), hash: (token) => `hashed:${[...token].reverse().join("")}` });

  it("lists everyone's from the instance's store with no call to the engine, and revokes one as the operator", async () => {
    const fetched = vi.fn(async () => new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", fetched);
    const apiKeys = kept();
    const adams = await apiKeys.create({ userId: "usr_kc_adam", label: "CLI" });
    await apiKeys.create({ userId: "usr_kc_sam", label: "Agent" });
    const client = createOperatorClient({ engine: { url: "http://engine.test", reader: "reader-token", admin: "admin-token" }, provider: createMockProvider(), env: {}, pricing, apiKeys });

    const listed = await client.listPeopleApiKeys();
    expect(listed.source).toBe("live");
    expect(listed.data.map((key) => [key.user_id, key.label]).sort()).toEqual([["usr_kc_adam", "CLI"], ["usr_kc_sam", "Agent"]]);
    // The key itself isn't the instance's to show.
    expect(JSON.stringify(listed.data)).not.toContain(adams.secret);

    expect((await client.revokePersonApiKey(adams.id)).data).toMatchObject({ user_id: "usr_kc_adam", status: "revoked", revoked_by: "operator" });
    expect(await apiKeys.verify(adams.secret)).toBeNull();
    expect((await client.revokePersonApiKey("key_unknown")).data).toBeNull();
    expect(fetched).not.toHaveBeenCalled();
  });

  it("is the mock's in mock-only mode, whatever store it is given", async () => {
    const apiKeys = kept();
    await apiKeys.create({ userId: "usr_kc_adam", label: "CLI" });
    const client = createOperatorClient({ provider: createMockProvider(), env: { MOCK_ONLY: "1" }, pricing, apiKeys });
    const listed = await client.listPeopleApiKeys();
    expect(listed.source).toBe("mock");
    expect(listed.data.length).toBeGreaterThan(0);
    expect(new Set(listed.data.map((key) => key.user_id))).toEqual(new Set(["usr_demo_sam", "usr_demo_priya", "usr_demo_adam"]));
    // A workspace's key is nobody's own, so it isn't among them.
    expect(listed.data.map((key) => key.id)).not.toContain("key_northlight_render");

    const first = listed.data.find((key) => key.status === "active");
    expect((await client.revokePersonApiKey(first?.id ?? "")).data).toMatchObject({ status: "revoked", revoked_by: "operator" });
    expect((await apiKeys.listAll())[0]?.status).toBe("active");
  });
});

describe("invitations for new people, for an operator", () => {
  it("makes, lists and withdraws them in the instance's own store with no call to the engine, in mock-only mode too", async () => {
    const fetched = vi.fn(async () => new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", fetched);
    const invitations = createPersonInvitations({ store: memoryPersonInvitationStore(), hash: (token) => `hashed:${token}` });
    const client = createOperatorClient({ provider: createMockProvider(), env: { MOCK_ONLY: "1" }, pricing, invitations });

    const made = await client.createPersonInvitation({ label: "December beta", maxUses: 50, by: "usr_demo_sam" });
    expect(made.source).toBe("live");
    expect(made.data).toMatchObject({ label: "December beta", max_uses: 50, used: 0, status: "waiting", invited_by: "usr_demo_sam" });
    const listed = await client.listPersonInvitations();
    expect(listed.data).toMatchObject([{ id: made.data.id, label: "December beta" }]);
    // The link is in the answer to making it, and nowhere after.
    expect(JSON.stringify(listed.data)).not.toContain(made.data.path);

    expect((await client.revokePersonInvitation(made.data.id)).data).toBe(true);
    expect((await client.revokePersonInvitation(made.data.id)).data).toBe(false);
    expect((await client.listPersonInvitations()).data).toMatchObject([{ status: "revoked" }]);
    expect(fetched).not.toHaveBeenCalled();
    expect(OPERATOR_DATA_SOURCES).toMatchObject({ listPersonInvitations: "live", createPersonInvitation: "live", revokePersonInvitation: "live" });
  });

  it("has none to list, and can make none, where nothing keeps them", async () => {
    const client = createOperatorClient({ provider: createMockProvider(), env: { MOCK_ONLY: "1" }, pricing });
    expect((await client.listPersonInvitations()).data).toEqual([]);
    expect((await client.revokePersonInvitation("pinv_1")).data).toBe(false);
    await expect(client.createPersonInvitation({ label: "Beta", by: null })).rejects.toThrow();
  });
});
