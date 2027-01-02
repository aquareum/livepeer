import { type CustomerCosts, balanceInCredits, MOCK_ONLY_DEMO_KEY, OPERATOR_ROLES, OutcomeUnknown, operatorCan, createApiClient, createMockProvider, createOperatorClient, createPersonInvitations, memoryPersonInvitationStore, type DeviceSession, type InstanceDescription, type OperatorRole } from "@livepeer/api-client";
import { describePrivacy } from "@livepeer/user-app/privacy";
import { describeStudio } from "@livepeer/user-app/studio-mediums";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { postgresBrowserSessionStore } from "../browser-sessions/postgres";
import { browserSessions } from "../browser-sessions/sessions";
import { openTestDatabase, testDatabase } from "../data/testing";
import { moderation } from "../moderation/moderation";
import { postgresModerationStore } from "../moderation/postgres";
import { resultReports } from "../moderation/results";
import { postgresResultReportStore } from "../moderation/results-postgres";
import { auditLog } from "../operator-devices/audit";
import { operatorDeviceSessions } from "../operator-devices/sessions";
import { TEST_SECRET, testAudit, testOperatorDevices } from "../operator-devices/testing";
import { operators } from "../operators";
import { teamManagement } from "../operators/manage";
import { teamAgents } from "../team-agents";
import { jobCancels } from "../team-agents/cancels";
import { serviceAlerts } from "../alerts/service-alerts";
import { jobClaims } from "../team-agents/claims";
import { agentFindings } from "../team-agents/findings";
import { TEAM_AGENT_POSTS } from "../team-agents/reads";
import { runOperation } from "./dispatch";
import { failureOf, missingFrom } from "./failure";
import { ApiError, OPERATIONS, describeNewAccounts, matchOperation, type Account, type AlertsAccess, type Context, type DeviceAccess } from "./operations";
import { listStatements, readStatement } from "../operator/statements";

const provider = createMockProvider();
const client = createApiClient({ env: { MOCK_ONLY: "1" }, provider });
const operator = createOperatorClient({ provider, env: { MOCK_ONLY: "1" }, pricing: { creditsPerUsd: 100, default: 1.3 } });

const instance: InstanceDescription = {
  api_version: "1",
  name: "Test instance",
  logo: { symbol: null, wordmark: null, tint: true },
  theme: { dark: {}, light: {} },
  surfaces: { app: true, console: true, api: true, mcp: true, mobile: true, mobile_console: true },
  mobile: { ios: { bundle_id: "org.livepeer.app.dev", minimum_version: null }, android: null },
  sign_in: { methods: ["email"], sign_up: "open" },
  content: { characters: true, adult_content: false },
  home: { background_image: null, background_poster: null, background_video: null, aurora: false },
};

const labels = async () => [{ app: "text-to-video", name: "Text to video", work: "Text to video" }];

const phone: DeviceSession = { id: "dev_1", name: "Test iPhone", platform: "ios", created_at: "2026-11-20T09:00:00Z", last_used_at: "2026-11-20T09:00:00Z", current: true };
const devices: DeviceAccess = {
  redeemCode: async ({ code }) => (code === "good" ? { token: "aqd_test", device: phone } : null),
  list: async (userId, currentId) => (userId === "usr_demo_adam" ? [{ ...phone, current: phone.id === currentId }] : []),
  setWorkspace: vi.fn(async (id: string) => id === phone.id),
  revoke: async (userId, id) => userId === "usr_demo_adam" && id === phone.id,
  revokeAll: vi.fn(async () => 1),
};
const agentModelMenu = async () => [];
const chatAvailability = async () => ({ available: true, memory: { extract: true, embeddings: true } });
const studioMediums = async () => describeStudio([]);
await openTestDatabase();
const desk = moderation(postgresModerationStore(testDatabase()));
const removeResult = vi.fn(async () => {});
const results = resultReports(postgresResultReportStore(testDatabase()), { open: async () => ({ prompt: "What it was made from", file: { kind: "image", address: "/file" } }), remove: removeResult }, (id) => `/console/${id}`);
const audit = auditLog(testAudit());
const alerts: AlertsAccess = { offered: async () => true, accepts: () => true, reportFiled: vi.fn(), phoneAdded: vi.fn(), agentFound: vi.fn(), test: async () => "sent" };
const holdApiKeys = vi.fn(async () => {});
const forgetApiKeys = vi.fn(async () => {});
const forgetInvitation = vi.fn(async () => {});
const holdCharacters = vi.fn(async () => {});
const browsers = browserSessions(postgresBrowserSessionStore(testDatabase(), TEST_SECRET), TEST_SECRET);
const agents = { list: vi.fn(async () => []), revoke: vi.fn(async () => false), setWorkspace: vi.fn(async () => true), setLimit: vi.fn(async () => null), hold: vi.fn(async () => {}), endAll: vi.fn(async () => 0) };
const trustedApps = { list: vi.fn(async () => []), add: vi.fn(), remove: vi.fn(async () => false) };
const passkeys = { list: vi.fn(async () => []), remove: vi.fn(async (_userId: string, id: string) => id === "cred_mine"), forget: vi.fn(async () => undefined) };
const signInMethods = { of: vi.fn(async (userId: string) => ({ readable: true, methods: [{ kind: "passkey" as const, id: `cred_${userId}`, name: "iPhone", provider: null, added_at: null }] })) };
/** Nobody has confirmed anything, until a test says so. */
const confirmation = { until: vi.fn(async (): Promise<string | null> => null), read: vi.fn((): { userId: string; at: number } | null => null), note: vi.fn(async () => {}) };
const base: Context = { via: "api_key", agent: null, trustedApps, passkeys, signInMethods, teamAgents: teamAgents(), jobClaims: jobClaims(), jobCancels: jobCancels(), findings: agentFindings(), serviceAlerts: serviceAlerts(), client, confirmation, operator: null, operatorRole: null, can: () => false, describeRole: (role) => ({ name: role, can: "" }), nameActors: async (actors, query) => actors.filter((actor) => !query.trim() || [actor.name, actor.label, actor.actor_id].some((value) => value?.toLowerCase().includes(query.trim().toLowerCase()))), newAccounts: async () => ({ start: { grantId: "grt_launch", allowance: { amount: "5.00", currency: "USD" } }, live: false }), account: null, sender: { id: "usr_key", workspaceId: null, key: "Card app" }, team: teamManagement(), devices, operatorDevice: null, operatorDevices: operatorDeviceSessions(testOperatorDevices(), TEST_SECRET, audit), audit, alerts, moderation: desk, results, funds: async () => null, forgetBuilderKey: async () => {}, browsers, agents, holdApiKeys, holdCharacters, namesOf: async () => new Map(), statements: { list: listStatements, read: readStatement }, forgetApiKeys, forgetInvitation, privacy: async () => describePrivacy(), instance, labels, offeredIn: async () => [], catalogue: async () => [], models: async () => [], adultShown: async () => false, owners: async () => [{ name: "Sam Whitfield", email: "sam@example.test" }], agentModelMenu, chatAvailability, studioMediums };
/** A caller with a place on the team: the operator client, and what that role may do. */
const seat = (role: OperatorRole): Pick<Context, "via" | "operator" | "operatorRole" | "can"> => ({ via: "browser", operator, operatorRole: role, can: (action) => operatorCan(role, action) });
const owner = seat("owner");
const adam: Account = { user: { id: "usr_demo_adam", name: "Jo Rivera", email: "jo@example.test" }, role: "user", deviceId: "dev_1" };

const priyaIdentity = { userId: "usr_demo_priya", name: "Priya", email: null, role: "user" as const };

describe("public API operations", () => {
  it("names and routes are unique", async () => {
    expect(new Set(OPERATIONS.map((operation) => operation.name)).size).toBe(OPERATIONS.length);
    expect(new Set(OPERATIONS.map((operation) => `${operation.method} ${operation.path}`)).size).toBe(OPERATIONS.length);
  });

  it("every operation describes itself and its input for agents", async () => {
    for (const operation of OPERATIONS) {
      expect(operation.description.length).toBeGreaterThan(20);
      expect(operation.input).toMatchObject({ type: "object" });
    }
  });

  it("matches REST routes and extracts path inputs", async () => {
    expect(matchOperation("GET", ["offerings"])?.operation.name).toBe("list_capabilities");
    expect(matchOperation("POST", ["conversations", "cnv_1", "messages"])).toMatchObject({ operation: { name: "send_message" }, params: { id: "cnv_1" } });
    expect(matchOperation("GET", ["nope"])).toBeNull();
    expect(matchOperation("DELETE", ["offerings"])).toBeNull();
  });

  it("refuses characters where they are switched off, but lets a person delete their own", async () => {
    const off: Context = { ...base, instance: { ...instance, content: { ...instance.content, characters: false } } };
    const named = (name: string) => OPERATIONS.find((operation) => operation.name === name)!;
    for (const name of ["list_characters", "get_character", "create_character", "update_character", "report_character", "block_character"]) {
      await expect(runOperation(named(name), off, { slug: "lumen" }, null), name).rejects.toMatchObject({ status: 403, code: "characters_off" });
    }
    await expect(runOperation(named("delete_character"), off, { slug: "missing" }, null)).rejects.toMatchObject({ status: 404 });
    expect(await runOperation(named("list_characters"), base, {}, null)).toEqual(expect.any(Array));
  });

  it("says dollars everywhere, and has no plans where the owner pays", async () => {
    const owned: Context = { ...base, instance: { ...instance, payments_mode: "owner", credits_per_usd: 100 } };
    const named = (name: string) => OPERATIONS.find((operation) => operation.name === name)!;
    expect(await runOperation(named("quote_generation"), owned, { kind: "video", app: "text-to-video", duration_seconds: 5 }, null)).toMatchObject({ credits: expect.any(Number), usd: expect.stringMatching(/^\d+\.\d{2}$/) });
    expect(await runOperation(named("get_account"), owned, {}, null)).toMatchObject({ plan: null, plans: [], packs: [], top_up: null });
    for (const name of ["operator_list_plans", "operator_assign_plan"]) {
      await expect(runOperation(named(name), { ...owned, ...owner }, { id: "usr_demo_adam", plan_id: null }, null), name).rejects.toMatchObject({ status: 403, code: "selling_off" });
    }
    // Where customers pay, the dollars are there too, beside the credits older apps read.
    expect(await runOperation(named("get_balance"), base, {}, null)).toMatchObject({ credits: expect.any(Number), usd: expect.stringMatching(/^\d+\.\d{2}$/) });
    expect(await runOperation(named("operator_list_plans"), { ...base, ...owner }, {}, null)).not.toHaveLength(0);
  });

  it("runs the main flow: generate, then poll", async () => {
    const create = OPERATIONS.find((operation) => operation.name === "create_generation")!;
    const created = (await create.run(base, { kind: "video", app: "text-to-video", prompt: "A harbour at first light" })) as { id: string; state: string };
    expect(created.state).toBe("queued");
    const get = OPERATIONS.find((operation) => operation.name === "get_generation")!;
    expect(await get.run(base, { id: created.id })).toMatchObject({ id: created.id });
    await expect(get.run(base, { id: "gen_missing" })).rejects.toMatchObject({ status: 404 });
  });

  it("starts one generation for one operation_ref, and refuses it for anything else", async () => {
    const run = (input: Record<string, unknown>) => OPERATIONS.find((operation) => operation.name === "create_generation")!.run({ ...base, client: createApiClient({ env: { MOCK_ONLY: "1" }, user: { id: "usr_refs", name: "Rae" }, provider: createMockProvider() }) }, input) as Promise<{ id: string }>;
    const shot = { kind: "image", app: "text-to-image", prompt: "A harbour at noon", operation_ref: "noon-1" };
    const [first, second] = await Promise.all([run(shot), run(shot)]);
    expect(second.id).toBe(first.id);
    // A field left out and its default are the same request.
    expect((await run({ ...shot, aspect: "16:9" })).id).toBe(first.id);
    await expect(run({ ...shot, aspect: "1:1" })).rejects.toMatchObject({ status: 409, code: "operation_ref_conflict" });
    for (const operation_ref of ["", "two words", "x".repeat(201), 5]) await expect(run({ ...shot, operation_ref })).rejects.toMatchObject({ status: 400 });
    expect((await run({ ...shot, operation_ref: null })).id).not.toBe(first.id);
  });

  it("generates from an input named by library id, and refuses one it can't use with a code", async () => {
    const run = (name: string, input: Record<string, unknown>) => OPERATIONS.find((operation) => operation.name === name)!.run(base, input);
    const library = (await run("search_library", {})) as Array<{ id: string; kind: string }>;
    const still = library.find((item) => item.kind === "image")!;
    const clip = library.find((item) => item.kind === "video")!;
    const shot = { kind: "video", app: "image-to-video", prompt: "The poster's sun rises over a real sea" };

    const framed = (await run("create_generation", { ...shot, first_frame: still.id, last_frame: still.id, references: [still.id] })) as { id: string; request: Record<string, unknown>; inputs: Array<{ role: string; media_id: string }> };
    expect(framed.request).toMatchObject({ first_frame: still.id, last_frame: still.id, references: [still.id] });
    expect(framed.inputs.map((input) => input.role)).toEqual(["first_frame", "last_frame", "reference"]);
    expect(await run("get_generation", { id: framed.id })).toMatchObject({ request: { first_frame: still.id }, inputs: [{ media_id: still.id }, { media_id: still.id }, { media_id: still.id }] });

    const edited = (await run("create_generation", { kind: "image", app: "image-edit", prompt: "Print it in three colours", source: still.id })) as { request: Record<string, unknown>; inputs: unknown[] };
    expect(edited.request).toMatchObject({ source: still.id });
    expect(edited.inputs).toEqual([expect.objectContaining({ role: "source", media_id: still.id, kind: "image" })]);

    await expect(run("create_generation", { kind: "image", app: "image-edit", prompt: "Print it in three colours" })).rejects.toMatchObject({ status: 400, code: "input_required" });
    await expect(run("create_generation", { kind: "image", app: "image-edit", prompt: "Print it", source: clip.id })).rejects.toMatchObject({ status: 400, code: "input_wrong_kind" });
    await expect(run("create_generation", { ...shot, first_frame: "med_nothing" })).rejects.toMatchObject({ status: 404, code: "input_not_found" });
    await expect(run("create_generation", { ...shot, app: "text-to-video", first_frame: still.id })).rejects.toMatchObject({ status: 400, code: "input_not_allowed" });
    await expect(run("create_generation", { ...shot, references: [still.id, still.id, still.id, still.id] })).rejects.toMatchObject({ status: 400, code: "input_not_allowed" });
  });

  it("swaps up to four people from their photos, with no words needed", async () => {
    const create = OPERATIONS.find((operation) => operation.name === "create_generation")!;
    const library = (await OPERATIONS.find((operation) => operation.name === "search_library")!.run(base, {})) as Array<{ id: string; kind: string; duration_seconds: number | null }>;
    const photo = library.find((item) => item.kind === "image")!.id;
    const swap = { kind: "video", app: "storyboard/fal-h3-max-recast", prompt: "", resolution: "720p", source: library.find((item) => item.kind === "video" && item.duration_seconds === 10)!.id };
    expect(missingFrom(create.input, swap)).toBeNull();
    expect(await create.run(base, { ...swap, references: [photo, photo] })).toMatchObject({ request: { prompt: "", references: [photo, photo] }, inputs: [{ role: "source" }, { role: "reference" }, { role: "reference" }] });
    await expect(create.run(base, { ...swap, references: Array(5).fill(photo) })).rejects.toMatchObject({ status: 400, code: "input_not_allowed" });
    // Every other model still needs them.
    for (const app of ["text-to-video", "storyboard/fal-happywan-edit"]) await expect(create.run(base, { ...swap, app })).rejects.toMatchObject({ status: 400, code: "missing_input" });
    expect(missingFrom(create.input, { kind: "video", app: "text-to-video" })).toMatchObject({ code: "missing_input" });
  });

  it("refuses operator operations without the operator role", async () => {
    const overview = OPERATIONS.find((operation) => operation.name === "operator_overview")!;
    await expect(overview.run(base, {})).rejects.toBeInstanceOf(ApiError);
    await expect(overview.run({ ...base, ...owner }, {})).resolves.toHaveProperty("jobs_today");
  });

  it("an agent can administer a user: suspend, top up, assign a plan", async () => {
    const run = (name: string, input: Record<string, unknown>) => OPERATIONS.find((operation) => operation.name === name)!.run({ ...base, ...owner }, input);
    await run("operator_set_user_status", { id: "usr_demo_priya", status: "paused" });
    expect((await provider.budgets.getAllocation("usr_demo_priya"))?.status).toBe("paused");
    expect(devices.revokeAll).toHaveBeenCalledWith("usr_demo_priya");
    // Their API keys stop with them, and come back when they are resumed.
    expect(holdApiKeys).toHaveBeenLastCalledWith("usr_demo_priya", true);
    expect(agents.hold).toHaveBeenLastCalledWith("usr_demo_priya", true);
    expect(holdCharacters).toHaveBeenLastCalledWith("usr_demo_priya", true);
    await run("operator_set_user_status", { id: "usr_demo_priya", status: "active" });
    expect(holdApiKeys).toHaveBeenLastCalledWith("usr_demo_priya", false);
    expect(agents.hold).toHaveBeenLastCalledWith("usr_demo_priya", false);
    await run("operator_set_user_status", { id: "usr_demo_priya", status: "paused" });
    const before = Number((await provider.budgets.getAllocation("usr_demo_priya"))?.available.amount);
    await run("operator_top_up_user", { id: "usr_demo_priya", amount_usd: 10 });
    expect(Number((await provider.budgets.getAllocation("usr_demo_priya"))?.available.amount)).toBeCloseTo(before + 10);
    // The same reference sent again, as after a lost answer, adds nothing more.
    for (const _ of [1, 2]) await run("operator_top_up_user", { id: "usr_demo_priya", amount_usd: 10, operation_ref: "agent-1" });
    expect(Number((await provider.budgets.getAllocation("usr_demo_priya"))?.available.amount)).toBeCloseTo(before + 20);
    await expect(run("operator_top_up_user", { id: "usr_demo_priya", amount_usd: 10, operation_ref: "" })).rejects.toMatchObject({ status: 400 });
    // A caller who named none is told which one to repeat with.
    const lost = vi.spyOn(provider.budgets, "topUpAllocation").mockImplementationOnce(async (_id, _amount, ref) => Promise.reject(new OutcomeUnknown(ref)));
    await expect(runOperation(OPERATIONS.find((operation) => operation.name === "operator_top_up_user")!, { ...base, ...owner }, { id: "usr_demo_priya", amount_usd: 10 }, null)).rejects.toMatchObject({ status: 504, code: "outcome_unknown", message: expect.stringMatching(/operation_ref [0-9a-f-]{36}/) });
    lost.mockRestore();
    await run("operator_assign_plan", { id: "usr_demo_priya", plan_id: "pln_studio" });
    expect((await provider.plans.getUserPlan("usr_demo_priya"))?.id).toBe("pln_studio");
  });

  it("every operator operation that changes something says what role it needs, and no read does but the one that opens something private", async () => {
    for (const operation of OPERATIONS.filter((entry) => entry.operator)) {
      if (operation.name === "operator_open_reported_result") expect(operation.needs).toBe("resolve_report");
      else if (operation.method === "GET") expect(operation.needs, operation.name).toBeUndefined();
      // An agent on the team has no role. What it may write is refused to everyone else by the operation itself.
      else if (operation.name in TEAM_AGENT_POSTS) expect(operation.needs).toBeUndefined();
      else expect(operation.needs, operation.name).toBeDefined();
    }
    expect(OPERATIONS.filter((operation) => operation.needs && !operation.operator)).toEqual([]);
  });

  it("lists the person's browsers and signs them out, one or all but the one asking", async () => {
    const run = (account: Account | null, name: string, input: Record<string, unknown> = {}) => runOperation(OPERATIONS.find((operation) => operation.name === name)!, { ...base, via: account ? "browser" : "api_key", account }, input, null);
    const [here, there, sams] = [await browsers.start({ identity: priyaIdentity, builderKey: null, userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/142.0.0.0 Safari/537.36" }), await browsers.start({ identity: priyaIdentity, builderKey: null }), await browsers.start({ identity: { ...priyaIdentity, userId: "usr_demo_sam" }, builderKey: null })];
    const priya: Account = { user: { id: "usr_demo_priya", name: "Priya", email: null }, role: "user", deviceId: null, browserId: here.session.id };

    // An API key is nobody's browser, and manages nothing about the account.
    await expect(run(null, "list_browser_sessions")).rejects.toMatchObject({ status: 403, code: "account_required" });
    await expect(run(null, "revoke_other_browser_sessions")).rejects.toMatchObject({ status: 403, code: "account_required" });

    const listed = (await run(priya, "list_browser_sessions")) as Array<{ id: string }>;
    expect(listed).toHaveLength(2);
    expect(listed).toEqual(expect.arrayContaining([expect.objectContaining({ id: here.session.id, name: "Chrome on macOS", current: true }), expect.objectContaining({ id: there.session.id, name: "A browser", current: false })]));
    await expect(run(priya, "revoke_browser_session", { id: sams.session.id })).rejects.toMatchObject({ status: 404 });
    expect(await run(priya, "revoke_browser_session", { id: there.session.id })).toEqual({ deleted: true });
    expect(await run(priya, "revoke_other_browser_sessions")).toEqual({ deleted: false });
    await browsers.start({ identity: priyaIdentity, builderKey: null });
    expect(await run(priya, "revoke_other_browser_sessions")).toEqual({ deleted: true });
    expect(await run(priya, "list_browser_sessions")).toMatchObject([{ id: here.session.id, current: true }]);
    expect(await browsers.find(sams.token)).not.toBeNull();
  });

  it("lists how a person signs in to that person, and to no API key", async () => {
    const operation = OPERATIONS.find(({ name }) => name === "list_sign_in_methods")!;
    const priya: Account = { user: { id: "usr_demo_priya", name: "Priya", email: null }, role: "user", deviceId: null };
    const of = vi.fn(async () => ({ readable: true, methods: [] }));
    await expect(runOperation(operation, { ...base, via: "api_key", account: null, signInMethods: { of } }, {}, null)).rejects.toMatchObject({ status: 403, code: "account_required" });
    expect(await runOperation(operation, { ...base, via: "browser", account: priya, signInMethods: { of } }, {}, null)).toEqual({ readable: true, methods: [] });
    expect(of.mock.calls).toEqual([["usr_demo_priya"]]);
  });

  it("asks a browser for a recent sign-in before an operator's change, and for none to read", async () => {
    const run = (stale: boolean, name: string, input: Record<string, unknown> = {}) => runOperation(OPERATIONS.find((operation) => operation.name === name)!, { ...base, ...owner, ...(stale ? { signInStale: true } : {}) }, input, null);
    await expect(run(true, "operator_overview")).resolves.toHaveProperty("jobs_today");
    await expect(run(true, "operator_create_grant", { label: "Launch", amount_usd: 1 })).rejects.toMatchObject({ status: 403, code: "sign_in_again" });
    await expect(run(false, "operator_create_grant", { label: "Launch", amount_usd: 1 })).resolves.toHaveProperty("id");
    // An everyday change asks for none, and one of its kind that can't be undone does.
    await expect(run(true, "operator_resolve_report", { id: "rep_none", outcome: "dismissed" })).rejects.toMatchObject({ status: 404 });
    for (const [name, outcome] of [["operator_resolve_report", "hidden"], ["operator_resolve_result_report", "removed"]] as const) await expect(run(true, name, { id: "rep_none", outcome })).rejects.toMatchObject({ code: "sign_in_again" });
  });

  it("lets anyone on the team see and remove their own passkeys, with any sign-in", async () => {
    const run = (name: string, input: Record<string, unknown> = {}) => runOperation(OPERATIONS.find((operation) => operation.name === name)!, { ...base, ...seat("viewer"), account: { user: { id: "usr_demo_sam", name: "Sam Whitfield", email: null }, role: "operator", deviceId: null }, signInStale: true }, input, null);
    expect(await run("operator_list_passkeys")).toEqual([]);
    expect(passkeys.list).toHaveBeenCalledWith("usr_demo_sam");
    expect(await run("operator_remove_passkey", { id: "cred_mine" })).toEqual({ deleted: true });
    await expect(run("operator_remove_passkey", { id: "cred_hers" })).rejects.toMatchObject({ status: 404 });
  });

  it("holds each operator to their role on the team, whatever the operation itself would do", async () => {
    const run = (role: OperatorRole, name: string, input: Record<string, unknown> = {}) => runOperation(OPERATIONS.find((operation) => operation.name === name)!, { ...base, ...seat(role) }, input, null);
    const refused = { status: 403, code: "role" };

    // Only an owner chooses which apps are trusted.
    for (const role of ["viewer", "member"] as const) {
      await expect(run(role, "operator_list_trusted_apps")).resolves.toEqual([]);
      await expect(run(role, "operator_trust_app", { name: "Studio", redirect_uri: "https://studio.example.com/callback" })).rejects.toMatchObject(refused);
      await expect(run(role, "operator_stop_trusting_app", { id: "app_1" })).rejects.toMatchObject(refused);
    }

    // Everyone reads.
    for (const role of OPERATOR_ROLES) await expect(run(role, "operator_overview")).resolves.toHaveProperty("jobs_today");

    // A viewer changes nothing.
    await expect(run("viewer", "operator_set_user_status", { id: "usr_demo_priya", status: "paused" })).rejects.toMatchObject(refused);
    await expect(run("viewer", "operator_set_capability_enabled", { app: "text-to-video", enabled: false })).rejects.toMatchObject(refused);
    await expect(run("viewer", "operator_top_up_user", { id: "usr_demo_priya", amount_usd: 5 })).rejects.toMatchObject(refused);

    // A member looks after people and jobs, and can switch a capability off, but sets no price and funds no grant.
    await expect(run("member", "operator_top_up_user", { id: "usr_demo_priya", amount_usd: 5 })).resolves.toBeDefined();
    await expect(run("member", "operator_set_capability_enabled", { app: "text-to-video", enabled: false })).resolves.toMatchObject({ enabled: false });
    await expect(run("member", "operator_set_capability", { app: "text-to-video", markup: 2 })).rejects.toMatchObject(refused);
    await expect(run("member", "operator_reset_capabilities")).rejects.toMatchObject(refused);
    await expect(run("member", "operator_create_grant", { label: "Pilot", amount_usd: 10 })).rejects.toMatchObject(refused);
    await expect(run("member", "operator_revoke_all_devices")).rejects.toMatchObject(refused);

    // An owner does all of it.
    await expect(run("owner", "operator_set_capability", { app: "text-to-video", markup: 2, enabled: true })).resolves.toMatchObject({ markup: 2, enabled: true });
    await expect(run("owner", "operator_create_grant", { label: "Pilot", amount_usd: 10 })).resolves.toMatchObject({ label: "Pilot" });

    // Someone who isn't an operator is still turned away by the operation, not by a role they don't have.
    await expect(runOperation(OPERATIONS.find((operation) => operation.name === "operator_create_grant")!, base, { label: "x", amount_usd: 1 }, null)).rejects.toMatchObject({ status: 403, code: undefined });
  });

  it("invites new people: a member makes a link with a cap, lists it and withdraws it, each written down, and a viewer only reads", async () => {
    const sam: Account = { user: { id: "usr_demo_sam", name: "Sam Whitfield", email: "sam@example.test" }, role: "operator", deviceId: null };
    const inviting = createOperatorClient({ provider, env: { MOCK_ONLY: "1" }, pricing: { creditsPerUsd: 100, default: 1.3 }, invitations: createPersonInvitations({ store: memoryPersonInvitationStore(), hash: (token) => `hashed:${token}` }) });
    const run = (role: OperatorRole, name: string, input: Record<string, unknown> = {}) => runOperation(OPERATIONS.find((operation) => operation.name === name)!, { ...base, ...seat(role), operator: inviting, account: sam }, input, null);
    const refused = { status: 403, code: "role" };

    const made = (await run("member", "operator_create_person_invitation", { label: "December beta", max_uses: 50 })) as { id: string; path: string };
    expect(made).toMatchObject({ label: "December beta", max_uses: 50, used: 0, status: "waiting", invited_by: "usr_demo_sam" });
    expect(made.path).toMatch(/^\/invite\/ivt_/);
    expect((await audit.list(1))[0]).toMatchObject({ event: "change", user_id: "usr_demo_sam", operation: "operator_create_person_invitation", target: made.id, detail: "50" });
    await expect(run("member", "operator_create_person_invitation", { label: "Too many", max_uses: 501 })).rejects.toMatchObject({ status: 400 });
    await expect(run("member", "operator_create_person_invitation", { label: "Too late", expires_at: "2031-01-01T00:00:00Z" })).rejects.toMatchObject({ status: 400 });
    await expect(run("viewer", "operator_create_person_invitation", { label: "Mine" })).rejects.toMatchObject(refused);

    // Everyone on the team sees the list; the link itself is never in it.
    const listed = await run("viewer", "operator_list_person_invitations");
    expect(listed).toMatchObject([{ id: made.id, label: "December beta" }]);
    expect(JSON.stringify(listed)).not.toContain(made.path);

    await expect(run("viewer", "operator_revoke_person_invitation", { id: made.id })).rejects.toMatchObject(refused);
    expect(await run("member", "operator_revoke_person_invitation", { id: made.id })).toEqual({ deleted: true });
    expect((await audit.list(1))[0]).toMatchObject({ operation: "operator_revoke_person_invitation", target: made.id });
    await expect(run("member", "operator_revoke_person_invitation", { id: made.id })).rejects.toMatchObject({ status: 404 });
    expect(await run("owner", "operator_list_person_invitations")).toMatchObject([{ status: "revoked" }]);
  });

  it("writes down an operator's change over the API, with what it was, and nothing for someone not on the team", async () => {
    const sam: Account = { user: { id: "usr_demo_sam", name: "Sam Whitfield", email: null }, role: "operator", deviceId: null };
    const run = (role: OperatorRole | null, name: string, input: Record<string, unknown>) => runOperation(OPERATIONS.find((operation) => operation.name === name)!, { ...base, ...(role ? seat(role) : {}), account: sam }, input, null);
    const before = (await audit.list(100)).length;
    await run("owner", "operator_top_up_user", { id: "usr_demo_priya", amount_usd: 5, operation_ref: "record-1" });
    expect((await audit.list(1))[0]).toMatchObject({ event: "change", user_id: "usr_demo_sam", device_id: null, operation: "operator_top_up_user", target: "usr_demo_priya", detail: "$5.00" });
    await run("owner", "operator_set_capability", { app: "text-to-video", enabled: false });
    expect((await audit.list(1))[0]).toMatchObject({ operation: "operator_set_capability", target: "text-to-video", detail: "switched off" });
    await expect(run("viewer", "operator_top_up_user", { id: "usr_demo_priya", amount_usd: 5, operation_ref: "record-2" })).rejects.toMatchObject({ code: "role" });
    await expect(run(null, "operator_top_up_user", { id: "usr_demo_priya", amount_usd: 5, operation_ref: "record-3" })).rejects.toMatchObject({ status: 403 });
    expect(await audit.list(100)).toHaveLength(before + 2);
  });

  it("runs the team: invite, add, change a role and remove, each written down, and only an owner may", async () => {
    const sam: Account = { user: { id: "usr_demo_sam", name: "Sam Whitfield", email: "sam@example.test" }, role: "operator", deviceId: null };
    const priya: Account = { user: { id: "usr_demo_priya", name: "Priya", email: null }, role: "operator", deviceId: null };
    const run = (role: OperatorRole, account: Account, name: string, input: Record<string, unknown> = {}) => runOperation(OPERATIONS.find((operation) => operation.name === name)!, { ...base, ...seat(role), account }, input, null);
    // Sam is an owner by a link from setup; nobody else is on the team yet.
    await operators().add({ userId: "usr_demo_sam", name: "Sam Whitfield", email: "sam@example.test" }, "owner", "usr_demo_sam");

    const invitation = (await run("owner", sam, "operator_create_invitation", { role: "member" })) as { id: string; path: string; role: string };
    expect(invitation).toMatchObject({ role: "member", invited_by: "Sam Whitfield" });
    expect(invitation.path).toMatch(/^\/join\/operator\/opi_/);
    await expect(run("owner", sam, "operator_create_invitation", { role: "admin" })).rejects.toMatchObject({ status: 400 });
    expect((await audit.list(1))[0]).toMatchObject({ event: "change", user_id: "usr_demo_sam", device_id: null, operation: "operator_create_invitation", target: invitation.id, detail: "member" });

    const added = await run("owner", sam, "operator_add_operator", { user_id: "usr_demo_priya", role: "viewer" });
    expect(added).toMatchObject({ user_id: "usr_demo_priya", role: "viewer", via: "added", added_by: "Sam Whitfield" });
    await expect(run("owner", sam, "operator_add_operator", { user_id: "usr_nobody", role: "viewer" })).rejects.toMatchObject({ status: 404 });

    // Everyone sees who is on the team and their own role; only an owner sees the links waiting.
    expect(await run("owner", sam, "operator_list_team")).toMatchObject({ role: "owner", operators: [{ user_id: "usr_demo_sam" }, { user_id: "usr_demo_priya" }], invitations: [{ id: invitation.id }] });
    expect(await run("viewer", priya, "operator_list_team")).toMatchObject({ role: "viewer", operators: [{}, {}], invitations: [] });

    // A viewer and a member manage nobody, but anyone may leave.
    for (const role of ["viewer", "member"] as const) {
      await expect(run(role, priya, "operator_create_invitation", { role: "viewer" })).rejects.toMatchObject({ status: 403, code: "role" });
      await expect(run(role, priya, "operator_set_operator_role", { user_id: "usr_demo_priya", role: "owner" })).rejects.toMatchObject({ status: 403, code: "role" });
      await expect(run(role, priya, "operator_remove_operator", { user_id: "usr_demo_sam" })).rejects.toMatchObject({ status: 403, code: "role" });
      await expect(run(role, priya, "operator_revoke_invitation", { id: invitation.id })).rejects.toMatchObject({ status: 403, code: "role" });
    }

    expect(await run("owner", sam, "operator_set_operator_role", { user_id: "usr_demo_priya", role: "member" })).toEqual({ ok: true });
    expect((await audit.list(1))[0]).toMatchObject({ operation: "operator_set_operator_role", target: "usr_demo_priya", detail: "member" });
    // The only owner can't step down or leave.
    await expect(run("owner", sam, "operator_set_operator_role", { user_id: "usr_demo_sam", role: "viewer" })).rejects.toMatchObject({ status: 409, code: "last_owner" });
    await expect(run("owner", sam, "operator_remove_operator", { user_id: "usr_demo_sam" })).rejects.toMatchObject({ status: 409, code: "last_owner" });

    expect(await run("owner", sam, "operator_revoke_invitation", { id: invitation.id })).toEqual({ deleted: true });
    await expect(run("owner", sam, "operator_revoke_invitation", { id: invitation.id })).rejects.toMatchObject({ status: 404 });

    expect(await run("member", priya, "operator_remove_operator", { user_id: "usr_demo_priya" })).toEqual({ deleted: true });
    expect((await audit.list(1))[0]).toMatchObject({ operation: "operator_remove_operator", user_id: "usr_demo_priya", target: "usr_demo_priya", detail: "left" });
    await expect(run("owner", sam, "operator_remove_operator", { user_id: "usr_demo_priya" })).rejects.toMatchObject({ status: 404 });
  });

  it("every operation outside the operator's says what it answers with", async () => {
    for (const operation of OPERATIONS) if (!operation.operator) expect(operation.output, operation.name).toBeDefined();
  });

  it("only an operator operation that says what it answers with is marked for phones, and the marked ones are exactly these", async () => {
    for (const operation of OPERATIONS.filter((entry) => entry.mobile)) {
      expect(operation.operator, operation.name).toBe(true);
      expect(operation.output, operation.name).toBeDefined();
      // A read is a GET and a change is not, so a change can never be made by following a link.
      expect(operation.method === "GET", operation.name).toBe(operation.mobile === "read");
    }
    const marked = (mark: "read" | "confirm") => OPERATIONS.filter((operation) => operation.mobile === mark).map((operation) => operation.name).sort();
    expect(marked("read")).toEqual(["operator_costs", "operator_get_alerts", "operator_health", "operator_list_capabilities", "operator_list_compute", "operator_list_grants", "operator_list_jobs", "operator_list_plans", "operator_list_reports", "operator_list_result_reports", "operator_list_users", "operator_new_accounts", "operator_open_reported_result", "operator_overview", "operator_status"]);
    expect(marked("confirm")).toEqual(["operator_resolve_report", "operator_resolve_result_report", "operator_set_alerts", "operator_set_user_status", "operator_test_alert"]);
  });

  it("answers the Status screen in one call, and says what needs the operator", async () => {
    const run = (name: string, input: Record<string, unknown> = {}) => OPERATIONS.find((operation) => operation.name === name)!.run({ ...base, ...owner }, input);
    const status = (await run("operator_status")) as { attention: Array<{ kind: string; message: string; count: number | null; opens: string }>; today: Record<string, unknown>; service: Record<string, unknown>; checked_at: string };
    expect(status.today).toMatchObject({ active_users: expect.any(Number), jobs: expect.any(Number), failed: expect.any(Number), revenue_usd: expect.any(Number), margin_usd: expect.any(Number) });
    expect(status.service).toMatchObject({ engine_ready: expect.any(Boolean), engine_version: expect.any(String) });
    expect(status.attention.some((entry) => entry.kind === "reports_waiting")).toBe(false);
    await desk.report("usr_demo_priya", { slug: "juno-live", name: "Juno", author: "relay-club" } as never, "spam", null);
    const after = (await run("operator_status")) as typeof status;
    expect(after.attention).toContainEqual({ kind: "reports_waiting", message: "1 report is waiting", count: 1, opens: "reports" });
    // With Studio off everywhere, or characters off, there is no Reports page for it to open.
    const where = async (change: Partial<InstanceDescription>) => ((await OPERATIONS.find((operation) => operation.name === "operator_status")!.run({ ...base, ...owner, instance: { ...instance, ...change } }, {})) as typeof status).attention.some((entry) => entry.kind === "reports_waiting");
    expect(await where({ surfaces: { ...instance.surfaces, app: false, mobile: true }, content: { ...instance.content, characters: true } })).toBe(true);
    expect(await where({ surfaces: { ...instance.surfaces, app: false, mobile: false } })).toBe(false);
    expect(await where({ content: { ...instance.content, characters: false } })).toBe(false);
  });

  it("says when the oldest job has waited ten minutes, and doesn't count a cancelled job as a failure", async () => {
    const client = owner.operator!;
    const health = (await client.getEngineHealth()).data;
    const jobs = (await client.listJobs(1)).data;
    const cancelled = Array.from({ length: 9 }, (_, index) => ({ ...jobs[0]!, id: `job_${index}`, state: "failed" as const, created_at: new Date().toISOString(), failure: { kind: "abandoned", message: "", status_code: null, body: null, payment_sent: false, reason: "cancelled" } }));
    const status = async (oldest: number | null) => {
      const operator = { ...client, getEngineHealth: async () => ({ data: { ...health, queued_jobs: 2, oldest_queued_s: oldest }, source: "mock" as const }), listJobs: async () => ({ data: cancelled, source: "mock" as const }) };
      return (await OPERATIONS.find((operation) => operation.name === "operator_status")!.run({ ...base, ...owner, operator }, {})) as { attention: Array<{ kind: string }>; service: Record<string, unknown> };
    };
    expect((await status(1439)).attention).toContainEqual({ kind: "jobs_waiting", message: "The oldest job has waited 23 minutes", count: 23, opens: "jobs" });
    expect((await status(1439)).service).toMatchObject({ queued_jobs: 2, oldest_queued_s: 1439 });
    for (const oldest of [null, 599]) expect((await status(oldest)).attention.filter((entry) => entry.kind.startsWith("jobs_"))).toEqual([]);
  });

  it("says when funds are low or gone, and nothing before any are added or when they can't be read", async () => {
    const kinds = async (funds: Awaited<ReturnType<Context["funds"]>>) =>
      ((await OPERATIONS.find((operation) => operation.name === "operator_status")!.run({ ...base, ...owner, funds: async () => funds }, {})) as { attention: Array<{ kind: string }> }).attention.filter((entry) => entry.kind === "funds_low");
    const standing = { left_usd: 40, funded_usd: 100, state: "at_risk" as const, risk: "pace" as const, days_left: 3 };
    expect(await kinds(standing)).toEqual([{ kind: "funds_low", message: "Funds are running low", count: null, opens: "status" }]);
    expect(await kinds({ ...standing, left_usd: 0, state: "blocked", risk: null, days_left: null })).toEqual([{ kind: "funds_low", message: "Funds have run out and jobs have stopped", count: null, opens: "status" }]);
    expect(await kinds({ ...standing, state: "active", risk: null })).toEqual([]);
    expect(await kinds({ left_usd: 0, funded_usd: 0, state: "blocked", risk: null, days_left: null })).toEqual([]);
    expect(await kinds(null)).toEqual([]);
  });

  it("filters and pages the operator's jobs, and searches users, on the server", async () => {
    const run = (name: string, input: Record<string, unknown> = {}) => OPERATIONS.find((operation) => operation.name === name)!.run({ ...base, ...owner }, input);
    const all = (await run("operator_list_jobs", { limit: 30 })) as Array<{ id: string; state: string; created_at: string }>;
    expect(all.length).toBe(30);
    const waiting = (await run("operator_list_jobs", { status: "queued" })) as typeof all;
    expect(waiting.length).toBeGreaterThan(0);
    expect(waiting.every((job) => job.state === "queued")).toBe(true);
    const failed = (await run("operator_list_jobs", { status: "failed", limit: "10" })) as typeof all;
    expect(failed.length).toBeGreaterThan(0);
    expect(failed.every((job) => job.state === "failed")).toBe(true);
    const older = (await run("operator_list_jobs", { before: all[9]!.created_at, limit: 5 })) as typeof all;
    expect(older.length).toBe(5);
    expect(older.every((job) => Date.parse(job.created_at) < Date.parse(all[9]!.created_at))).toBe(true);
    const newest = (await run("operator_list_jobs", { limit: 1 })) as Array<{ actor_id: string; app: string; created_at: string }>;
    const { actor_id, app, created_at } = newest[0]!;
    const theirs = (await run("operator_list_jobs", { user_id: actor_id, app })) as typeof newest;
    expect(theirs.length).toBeGreaterThan(0);
    expect(theirs.every((job) => job.actor_id === actor_id && job.app === app)).toBe(true);
    expect(((await run("operator_list_jobs", { from: created_at })) as typeof newest).every((job) => job.created_at >= created_at)).toBe(true);
    await expect(run("operator_list_jobs", { from: "yesterday" })).rejects.toMatchObject({ status: 400 });
    await expect(run("operator_list_jobs", { status: "exploded" })).rejects.toMatchObject({ status: 400 });
    await expect(run("operator_list_jobs", { before: "yesterday" })).rejects.toMatchObject({ status: 400 });

    const users = (await run("operator_list_users")) as Array<{ actor_id: string; label: string }>;
    const one = users[0]!;
    const found = (await run("operator_list_users", { query: ` ${one.actor_id.toUpperCase()} ` })) as typeof users;
    expect(found).toEqual([one]);
    expect(users.length).toBeGreaterThan(1);
    expect(await run("operator_list_users", { query: "no-one-is-called-this" })).toEqual([]);
  });

  it("only reads are open to guests, apart from collecting a sign-in, and none of them is the operator's", async () => {
    const open = OPERATIONS.filter((operation) => operation.public);
    expect(open.map((operation) => operation.name).sort()).toEqual(["create_device_session", "create_operator_device_session", "get_character", "get_chat_availability", "get_instance", "get_privacy", "list_agent_model_menu", "list_agent_models", "list_capabilities", "list_capability_labels", "list_catalogue", "list_characters", "list_models", "list_prompt_starters", "list_showcase", "list_studio_mediums", "quote_generation"]);
    for (const operation of open) expect((operation.method === "GET" || operation.name === "create_device_session" || operation.name === "create_operator_device_session") && !operation.operator, operation.name).toBe(true);
  });

  it("keeps from agents what is the person's own to do: the apps' sign-in plumbing, uploads from a device, workspaces, purchases, API keys, calls and going live", async () => {
    expect(OPERATIONS.filter((operation) => operation.mcp === false).map((operation) => operation.name).sort()).toEqual(["add_live_destination", "buy_credit_pack", "buy_credits", "change_api_key", "change_plan", "complete_upload", "confirm_person", "create_api_key", "create_device_session", "create_operator_challenge", "create_operator_device_session", "create_workspace", "delete_account", "delete_character", "delete_operator_device_session", "disconnect_agent", "end_call", "end_device_session", "get_member_usage", "get_purchase", "get_session_health", "get_workspace", "invite_member", "leave_workspace", "list_agents", "list_api_keys", "list_catalogue", "list_live_destinations", "list_live_looks", "list_owners", "remove_live_destination", "remove_member", "rename_workspace", "replace_api_key", "request_upload", "revoke_api_key", "revoke_invitation", "save_live_look", "set_agent_limit", "set_member_role", "share_media", "start_call", "start_purchase", "switch_account", "transfer_workspace", "unlock_operator_device_session"]);
  });

  it("changes only the agent's limit that was sent, and refuses one that isn't an amount", async () => {
    const run = (input: Record<string, unknown>) => OPERATIONS.find((operation) => operation.name === "set_agent_limit")!.run({ ...base, via: "device", account: adam }, { id: "agc_1", ...input });
    await expect(run({ daily_limit_credits: 100 })).rejects.toMatchObject({ status: 404 });
    expect(agents.setLimit).toHaveBeenLastCalledWith(adam.user.id, "agc_1", { dailyLimitCredits: 100 });
    await expect(run({ limit_credits: null })).rejects.toMatchObject({ status: 404 });
    expect(agents.setLimit).toHaveBeenLastCalledWith(adam.user.id, "agc_1", { limitCredits: null });
    for (const input of [{}, { limit_credits: 500, daily_limit_credits: 0 }, { limit_credits: 1.5 }]) await expect(run(input)).rejects.toMatchObject({ status: 400 });
  });

  it("says where to send a file, and refuses one it can't take with a reason a client can act on", async () => {
    const ask = OPERATIONS.find((operation) => operation.name === "request_upload")!;
    const done = OPERATIONS.find((operation) => operation.name === "complete_upload")!;
    // A person's phone: the file goes to their library. An API key of a personal account has none to go to.
    const phone: Context = { ...base, via: "device", account: adam, client: createApiClient({ env: { MOCK_ONLY: "1" }, provider, user: adam.user }) };
    await expect(ask.run(base, { kind: "image", name: "tide.png", content_type: "image/png", size_bytes: 2048 })).rejects.toMatchObject({ status: 403, code: "account_required" });
    const ticket = (await ask.run(phone, { kind: "image", name: "tide.png", content_type: "image/png", size_bytes: 2048, aspect: "1:1" })) as { id: string; url: string; method: string; headers: Record<string, string> };
    expect(ticket).toMatchObject({ method: "PUT", headers: { "Content-Type": "image/png" } });
    expect(ticket.url).toContain(ticket.id);
    // Nothing was sent yet, and a ticket nobody was given is not a ticket.
    await expect(done.run(phone, { id: ticket.id })).rejects.toMatchObject({ status: 409, code: "not_received" });
    await expect(done.run(phone, { id: "upl_unknown" })).rejects.toMatchObject({ status: 404, code: "upload_expired" });
    await expect(ask.run(phone, { kind: "image", name: "tide.heic", content_type: "image/heic", size_bytes: 2048 })).rejects.toMatchObject({ status: 415, code: "unsupported_type" });
    await expect(ask.run(phone, { kind: "video", name: "long.mp4", content_type: "video/mp4", size_bytes: 300 * 1024 * 1024 })).rejects.toMatchObject({ status: 413, code: "too_large" });
    await expect(ask.run(phone, { kind: "audio", name: "a.mp3", content_type: "audio/mpeg", size_bytes: 10 })).rejects.toMatchObject({ status: 400 });
  });

  it("collects a sign-in once, with a reason a client can act on when it can't", async () => {
    const collect = OPERATIONS.find((operation) => operation.name === "create_device_session")!;
    expect(await collect.run(base, { code: "good", verifier: "v", platform: "ios" })).toMatchObject({ token: "aqd_test", device: { id: "dev_1" } });
    await expect(collect.run(base, { code: "used", verifier: "v", platform: "ios" })).rejects.toMatchObject({ status: 400, code: "sign_in_expired" });
  });

  it("knows who is signed in, and refuses account operations to an API key", async () => {
    const run = (name: string, input: Record<string, unknown>, account: Account | null) => OPERATIONS.find((operation) => operation.name === name)!.run({ ...base, account }, input);
    expect(await run("get_me", {}, adam)).toMatchObject({ id: "usr_demo_adam", name: "Jo Rivera", role: "user", balance: { credits: expect.any(Number) } });
    expect(await run("get_me", {}, adam)).toHaveProperty("team_role", null);
    // Read from the team as it is now, for a phone or an app that carries no role itself.
    for (const role of OPERATOR_ROLES) {
      const team = { ...base.team, roleOf: async () => role };
      expect(await OPERATIONS.find((operation) => operation.name === "get_me")!.run({ ...base, team, account: { ...adam, role: "operator" } }, {})).toMatchObject({ role: "operator", team_role: role });
    }
    await expect(run("get_me", {}, null)).rejects.toMatchObject({ status: 403, code: "account_required" });
    expect(await run("list_devices", {}, adam)).toEqual([phone]);
    await expect(run("revoke_device", { id: "dev_other" }, adam)).rejects.toMatchObject({ status: 404 });
    expect(await run("revoke_device", { id: "dev_1" }, adam)).toEqual({ deleted: true });
    expect(await run("end_device_session", {}, adam)).toEqual({ deleted: true });
    await expect(run("end_device_session", {}, { ...adam, deviceId: null })).rejects.toMatchObject({ status: 400 });
  });

  it("says which account the person is working in, and lets an app switch to one they belong to", async () => {
    const run = (name: string, input: Record<string, unknown>, context: Partial<Context>) => OPERATIONS.find((operation) => operation.name === name)!.run({ ...base, via: "device", account: adam, ...context }, input);
    // What the tests before this ran comes out of the same budget, and some of it may finish while this one reads.
    const left = async () => balanceInCredits((await provider.budgets.getAllocation("usr_demo_adam"))!, { creditsPerUsd: 100, default: 1.3 });
    const inNorthlight = createApiClient({ env: { MOCK_ONLY: "1" }, provider, user: { id: "usr_demo_adam", name: "Jo Rivera" }, workspaceId: "wsp_northlight" });

    const before = await left();
    const me = (await run("get_me", {}, {})) as { balance: { credits: number } };
    expect(me).toMatchObject({ account: { id: "usr_demo_adam", kind: "workspace", role: "owner" } });
    expect(me.balance.credits).toBeLessThanOrEqual(before);
    expect(me.balance.credits).toBeGreaterThanOrEqual(await left());
    expect(await run("get_me", {}, { client: inNorthlight })).toMatchObject({ account: { id: "wsp_northlight", kind: "workspace", name: "Northlight Studio", role: "admin" }, balance: { credits: 36660 } });

    const list = (await run("list_accounts", {}, {})) as { current: string; accounts: Array<{ id: string }>; invitations: Array<Record<string, unknown>> };
    expect(list.accounts.map((entry) => entry.id)).toEqual(["usr_demo_adam", "wsp_northlight"]);
    // An app is told an invitation exists, never given the link that answers it.
    expect(list.invitations).toEqual([expect.objectContaining({ workspace_name: "Harbour Films", invited_by_name: "Sam Whitfield" })]);
    expect(list.invitations.some((invitation) => "token" in invitation)).toBe(false);

    expect(await run("switch_account", { account_id: "wsp_northlight" }, {})).toMatchObject({ current: "wsp_northlight" });
    expect(devices.setWorkspace).toHaveBeenLastCalledWith("dev_1", "wsp_northlight");
    expect(await run("switch_account", { account_id: "usr_demo_adam" }, { client: inNorthlight })).toMatchObject({ current: "usr_demo_adam" });
    expect(devices.setWorkspace).toHaveBeenLastCalledWith("dev_1", "usr_demo_adam");

    await expect(run("switch_account", { account_id: "wsp_harbour" }, {})).rejects.toMatchObject({ status: 404, code: "not_a_member" });
    await expect(run("switch_account", { account_id: "wsp_northlight" }, { via: "browser", account: { ...adam, deviceId: null } })).rejects.toMatchObject({ status: 400, code: "device_only" });
    await expect(run("list_accounts", {}, { account: null })).rejects.toMatchObject({ status: 403, code: "account_required" });
  });

  it("makes and runs a workspace for an app, and says in words what a role can't do", async () => {
    const fresh = createMockProvider();
    const as = (workspaceId: string | null) => createApiClient({ env: { MOCK_ONLY: "1" }, provider: fresh, user: { id: "usr_demo_adam", name: "Jo Rivera" }, workspaceId });
    const run = (name: string, input: Record<string, unknown>, context: Partial<Context> = {}) => OPERATIONS.find((operation) => operation.name === name)!.run({ ...base, via: "app", agent: { id: "agc_1", limitCredits: null, dailyLimitCredits: null }, account: { ...adam, deviceId: null }, client: as(null), ...context }, input);

    const made = (await run("create_workspace", { name: "Night Shoot" })) as { current: string; accounts: Array<{ id: string; name: string }> };
    expect(made.accounts.find((entry) => entry.id === made.current)).toMatchObject({ name: "Night Shoot", role: "owner" });
    expect(agents.setWorkspace).toHaveBeenLastCalledWith("agc_1", made.current);

    const inside = { client: as(made.current) };
    expect(await run("rename_workspace", { name: "Day Shoot" }, inside)).toMatchObject({ name: "Day Shoot" });
    const invitation = (await run("invite_member", { email: "priya@example.test", role: "member" }, inside)) as { id: string };
    expect(await run("get_workspace", {}, inside)).toMatchObject({ invitations: [expect.objectContaining({ id: invitation.id })] });
    expect(await run("revoke_invitation", { id: invitation.id }, inside)).toEqual({ deleted: true });
    await expect(run("invite_member", { email: "priya@example.test", role: "owner" }, inside)).rejects.toMatchObject({ status: 400 });
    // Anyone can use a link made for nobody in particular, so a blank address isn't taken to mean that.
    expect(await run("invite_member", { role: "member" }, inside)).toMatchObject({ email: null });
    for (const email of ["", "  "]) await expect(run("invite_member", { email, role: "member" }, inside), email).rejects.toThrow();
    // Its only owner can't walk away from it, and is told why.
    const stuck = await run("leave_workspace", {}, inside).catch((cause: unknown) => failureOf(cause));
    expect(stuck).toMatchObject({ status: 403, code: "role", message: expect.stringContaining("Transfer the workspace") });

    expect(await run("leave_workspace", {}, { client: as("wsp_northlight") })).toMatchObject({ current: "usr_demo_adam" });
    expect(agents.setWorkspace).toHaveBeenLastCalledWith("agc_1", null);
    for (const name of ["create_workspace", "get_workspace", "invite_member", "leave_workspace", "get_member_usage"]) await expect(run(name, { name: "x", email: "a@example.test", role: "member" }, { account: null }), name).rejects.toMatchObject({ status: 403, code: "account_required" });
  });

  it("sells a pack once for a reference, changes the plan, and leaves both to a signed-in person", async () => {
    const mine = createApiClient({ env: { MOCK_ONLY: "1" }, provider: createMockProvider(), user: adam.user });
    const run = (name: string, input: Record<string, unknown>, context: Partial<Context> = {}) => OPERATIONS.find((operation) => operation.name === name)!.run({ ...base, via: "app", account: { ...adam, deviceId: null }, client: mine, ...context }, input);
    const { packs, plans } = (await run("get_account", {})) as { packs: Array<{ id: string }>; plans: Array<{ id: string }> };
    const first = (await run("buy_credit_pack", { pack_id: packs[0]!.id, operation_ref: "pack-1" })) as { credits: number };
    expect(await run("buy_credit_pack", { pack_id: packs[0]!.id, operation_ref: "pack-1" })).toMatchObject({ credits: first.credits });
    await expect(run("buy_credit_pack", { pack_id: packs[0]!.id })).rejects.toMatchObject({ status: 400, code: "missing_input" });
    await expect(run("buy_credits", { amount: "-5", currency: "USD", operation_ref: "own-1" })).rejects.toMatchObject({ status: 400 });
    expect(await run("change_plan", { plan_id: plans[0]!.id })).toMatchObject({ plan: { id: plans[0]!.id } });
    expect(await run("change_plan", { plan_id: null })).toMatchObject({ plan: null });
    await expect(run("change_plan", {})).rejects.toMatchObject({ status: 400 });
    for (const [name, input] of [["buy_credit_pack", { pack_id: packs[0]!.id, operation_ref: "k" }], ["buy_credits", { amount: "5", currency: "USD", operation_ref: "k" }], ["change_plan", { plan_id: null }]] as const) await expect(run(name, input, { account: null }), name).rejects.toMatchObject({ status: 403, code: "account_required" });
  });

  it("names who to ask for budget only where the owner pays, and never to the team itself", async () => {
    const list = OPERATIONS.find((operation) => operation.name === "list_owners")!;
    const paid = { ...base, account: adam, instance: { ...instance, payments_mode: "owner" as const } };
    expect(await list.run({ ...base, account: adam }, {})).toEqual([]);
    expect(await list.run(paid, {})).toEqual([{ name: "Sam Whitfield", email: "sam@example.test" }]);
    expect(await list.run({ ...paid, account: { ...adam, role: "operator" } }, {})).toEqual([]);
  });

  it("runs Live and calls for an app: looks, destinations without their keys, a session's health, and a call ended", async () => {
    const run = (name: string, input: Record<string, unknown>) => OPERATIONS.find((operation) => operation.name === name)!.run({ ...base, account: adam }, input);
    const look = (await run("save_live_look", { name: "Rain", prompt: "Heavy rain at night" })) as { id: string };
    expect(await run("list_live_looks", {})).toEqual(expect.arrayContaining([expect.objectContaining({ id: look.id, name: "Rain" })]));
    const added = (await run("add_live_destination", { platform: "custom", label: "Ours", url: "rtmp://live.example.test/app", stream_key: "secret-key-1234" })) as { id: string };
    expect(JSON.stringify([added, await run("list_live_destinations", {})])).not.toContain("secret-key");
    await expect(run("add_live_destination", { platform: "elsewhere", label: "x", url: "rtmp://x.test", stream_key: "k" })).rejects.toMatchObject({ status: 400 });
    expect(await run("remove_live_destination", { id: added.id })).toEqual({ deleted: true });
    const call = (await run("start_call", { slug: "lumen", mode: "voice" })) as { id: string };
    expect(await run("end_call", { id: call.id })).toMatchObject({ id: call.id });
    await expect(run("end_call", { id: "call_gone" })).rejects.toMatchObject({ status: 404 });
    await expect(run("get_session_health", { id: "ses_gone" })).rejects.toMatchObject({ status: 404 });
  });

  it("answers an invitation by its id, only for the person it is waiting for, and moves an app into the workspace", async () => {
    const fresh = createMockProvider();
    const as = (id: string, name: string) => createApiClient({ env: { MOCK_ONLY: "1" }, provider: fresh, user: { id, name } });
    const run = (name: string, input: Record<string, unknown>, context: Partial<Context>) => OPERATIONS.find((operation) => operation.name === name)!.run({ ...base, via: "device", account: adam, client: as("usr_demo_adam", "Jo Rivera"), ...context }, input);
    const priya: Account = { user: { id: "usr_demo_priya", name: "Priya Raman", email: "priya@example.test" }, role: "user", deviceId: "dev_2" };

    // The invitation waits for Adam: nobody else can answer it, whoever knows its id.
    await expect(run("accept_invitation", { id: "inv_adam" }, { account: priya, client: as("usr_demo_priya", "Priya Raman") })).rejects.toMatchObject({ status: 404, code: "invitation_closed" });
    await expect(run("accept_invitation", { id: "inv_adam" }, { account: null })).rejects.toMatchObject({ status: 403 });

    const joined = (await run("accept_invitation", { id: "inv_adam" }, {})) as { current: string; accounts: Array<{ id: string; role: string }>; invitations: unknown[] };
    expect(joined.current).toBe("wsp_harbour");
    expect(joined.accounts.find((entry) => entry.id === "wsp_harbour")).toMatchObject({ role: "member" });
    expect(joined.invitations).toEqual([]);
    expect(devices.setWorkspace).toHaveBeenLastCalledWith("dev_1", "wsp_harbour");
    await expect(run("accept_invitation", { id: "inv_adam" }, {})).rejects.toMatchObject({ status: 404 });
  });

  it("declines an invitation and leaves the person where they were", async () => {
    const fresh = createMockProvider();
    const mine = createApiClient({ env: { MOCK_ONLY: "1" }, provider: fresh, user: { id: "usr_demo_adam", name: "Jo Rivera" } });
    const run = (name: string, input: Record<string, unknown>) => OPERATIONS.find((operation) => operation.name === name)!.run({ ...base, via: "device", account: adam, client: mine }, input);
    const calls = vi.mocked(devices.setWorkspace).mock.calls.length;
    expect(await run("decline_invitation", { id: "inv_adam" })).toMatchObject({ current: "usr_demo_adam", invitations: [] });
    expect((await mine.listAccounts()).data.accounts.map((entry) => entry.id)).toEqual(["usr_demo_adam", "wsp_northlight"]);
    expect(vi.mocked(devices.setWorkspace).mock.calls.length).toBe(calls);
    await expect(run("decline_invitation", { id: "inv_adam" })).rejects.toMatchObject({ status: 404, code: "invitation_closed" });
  });

  it("describes the instance and passes the agent's model and a cast character through", async () => {
    const run = (name: string, input: Record<string, unknown>) => OPERATIONS.find((operation) => operation.name === name)!.run(base, input);
    expect(await run("get_instance", {})).toMatchObject({ name: "Test instance", api_version: "1" });
    const conversation = (await run("create_conversation", { text: "A fox crossing a frozen lake", agent_model: "qwen3.8-27b" })) as { messages: Array<{ role: string; agent_model?: string | null }> };
    expect(conversation.messages[0]).toMatchObject({ role: "user", agent_model: "qwen3.8-27b" });
  });

  it("the demo key works on a mock-only instance and nowhere else", async () => {
    expect((await client.verifyApiKey(MOCK_ONLY_DEMO_KEY)).data).toMatchObject({ status: "active" });
    const real = createApiClient({ env: {}, provider });
    expect((await real.verifyApiKey(MOCK_ONLY_DEMO_KEY)).data).toBeNull();
  });

  it("deletes a conversation once, and says so when it's gone", async () => {
    const run = (name: string, input: Record<string, unknown>) => OPERATIONS.find((operation) => operation.name === name)!.run(base, input);
    const conversation = (await run("create_conversation", { text: "A heron on a still pond" })) as { id: string };
    expect(await run("delete_conversation", { id: conversation.id })).toEqual({ deleted: true });
    await expect(run("delete_conversation", { id: conversation.id })).rejects.toMatchObject({ status: 404 });
  });

  it("a follow-up can carry the shot's shape and length", async () => {
    const run = (name: string, input: Record<string, unknown>) => OPERATIONS.find((operation) => operation.name === name)!.run(base, input);
    const send = OPERATIONS.find((operation) => operation.name === "send_message")!;
    expect(Object.keys((send.input as { properties: object }).properties)).toEqual(expect.arrayContaining(["app", "aspect", "duration_seconds"]));
    const conversation = (await run("create_conversation", { text: "A heron on a still pond" })) as { id: string };
    expect(await run("send_message", { id: conversation.id, text: "Make it vertical", aspect: "9:16", duration_seconds: 10 })).toMatchObject({ id: conversation.id });
  });

  it("says what new accounts start with, for a phone that reads it and changes nothing", async () => {
    const grants = [{ id: "grt_launch", label: "Launch credits" }];
    const start = { grantId: "grt_launch", allowance: { amount: "5", currency: "USD" as const } };
    expect(describeNewAccounts(start, grants, true)).toEqual({ grant_id: "grt_launch", summary: "Each new person starts with $5.00 from Launch credits.", live: true });
    expect(describeNewAccounts({ ...start, grantId: "grt_gone" }, grants, true)).toMatchObject({ grant_id: null, summary: expect.stringContaining("is gone") });
    expect(describeNewAccounts(null, grants, false)).toEqual({ grant_id: null, summary: "No starting budget is set, so people who join can't run jobs.", live: false });
    const read = OPERATIONS.find((operation) => operation.name === "operator_new_accounts")!;
    expect(read.mobile).toBe("read");
    await expect(read.run(base, {})).rejects.toBeInstanceOf(ApiError);
    expect(await read.run({ ...base, ...owner }, {})).toMatchObject({ grant_id: "grt_launch", live: false });
  });

  it("carries on a conversation the instance has forgotten from the history a device sends", async () => {
    const run = (name: string, input: Record<string, unknown>) => OPERATIONS.find((operation) => operation.name === name)!.run(base, input);
    await expect(run("send_message", { id: "cnv_forgotten_1", text: "And at night?" })).rejects.toMatchObject({ status: 404 });
    const history = [
      { id: "msg_a", role: "user", text: "What is a heron?", created_at: "2026-11-28T10:00:00.000Z" },
      { id: "msg_b", role: "agent", text: "A wading bird.", created_at: "2026-11-28T10:00:05.000Z" },
      { id: "msg_c", role: "narrator", text: "Not a speaker the instance knows.", created_at: "2026-11-28T10:00:06.000Z" },
      "not an entry",
    ];
    const carried = (await run("send_message", { id: "cnv_forgotten_1", text: "And at night?", history })) as { id: string; messages: Array<{ id: string; role: string }> };
    expect(carried.id).toBe("cnv_forgotten_1");
    expect(carried.messages.slice(0, 2).map((message) => message.id)).toEqual(["msg_a", "msg_b"]);
    expect(carried.messages.some((message) => message.id === "msg_c")).toBe(false);
    expect(await run("get_conversation", { id: "cnv_forgotten_1" })).toMatchObject({ id: "cnv_forgotten_1" });
  });

  it("describes the studio and quotes a draft the way the web does", async () => {
    const run = (name: string, input: Record<string, unknown>) => OPERATIONS.find((operation) => operation.name === name)!.run(base, input);
    const studio = (await run("list_studio_mediums", {})) as Array<{ kind: string; modes: Array<{ value: string; available: boolean; needs_input: boolean }> }>;
    expect(studio.map((medium) => medium.kind)).toEqual(["video", "image", "audio"]);
    expect(studio[0]!.modes.find((mode) => mode.value === "edit")).toMatchObject({
      needs_input: true,
      available: false,
      input_app: null,
      inputs: [{ role: "source", label: "Video", accepts: ["video"], required: true }, { role: "reference", label: "Guide image", accepts: ["image"], required: false }],
    });
    expect(await run("quote_generation", { kind: "video", app: "text-to-video", duration_seconds: "10", resolution: "1080p" })).toEqual({ credits: 167, approximate: false, affordable: true });
    expect(await run("quote_generation", { kind: "image", app: "text-to-image" })).toEqual({ credits: 2, approximate: false, affordable: true });
  });
  it("lists what is in flight, cancels a waiting job and says when one can't be stopped", async () => {
    const run = (name: string, input: Record<string, unknown>) => OPERATIONS.find((operation) => operation.name === name)!.run({ ...base, client: createApiClient({ env: { MOCK_ONLY: "1" }, workspaceId: "wsp_northlight", provider: createMockProvider() }) }, input);
    const ids = async (input: Record<string, unknown>) => ((await run("list_generations", input)) as Array<{ id: string }>).map((entry) => entry.id);
    const draft = { kind: "image", app: "text-to-image", aspect: "1:1" };
    const waiting = (await run("create_generation", { ...draft, prompt: "A harbour at dawn #wait" })) as { id: string };
    expect(await ids({ open: "true" })).toContain(waiting.id);
    expect(await run("cancel_generation", { id: waiting.id })).toMatchObject({ state: "failed", credits_charged: 0, failure: { code: "cancelled" } });
    expect(await ids({ open: true })).not.toContain(waiting.id);
    expect(await ids({})).toContain(waiting.id);

    const started = (await run("create_generation", { ...draft, prompt: "A harbour at dusk" })) as { id: string };
    await new Promise((resolve) => setTimeout(resolve, 1400));
    await expect(run("cancel_generation", { id: started.id })).rejects.toMatchObject({ status: 409, code: "already_started" });
    await expect(run("cancel_generation", { id: "gen_nothing" })).rejects.toMatchObject({ status: 404 });
  });
  it("lists characters for guests, keeps adults-only ones off, and lets a person report and block", async () => {
    const run = (name: string, input: Record<string, unknown>, account: Account | null = adam) => OPERATIONS.find((operation) => operation.name === name)!.run({ ...base, account }, input);
    const guestList = (await run("list_characters", {}, null)) as Array<{ slug: string; mature: boolean }>;
    expect(guestList.length).toBeGreaterThan(0);
    expect(guestList.some((entry) => entry.mature)).toBe(false);
    await expect(run("get_character", { slug: "vesper" }, null)).rejects.toMatchObject({ status: 404 });
    expect(await run("get_character", { slug: "lumen" }, null)).toMatchObject({ name: "Lumen" });

    await expect(run("report_character", { slug: "lumen", reason: "spam" }, null)).rejects.toMatchObject({ status: 403, code: "account_required" });
    await expect(run("report_character", { slug: "lumen", reason: "rude" })).rejects.toMatchObject({ status: 400 });
    expect(await run("report_character", { slug: "lumen", reason: "impersonation", note: "  Claims to be a real tutor " })).toMatchObject({ character_slug: "lumen", author: "open-lens", note: "Claims to be a real tutor", state: "open" });
    expect(await run("block_character", { slug: "okon-the-editor" })).toEqual({ character_slug: "okon-the-editor", author: "cutting-room" });
    const after = (await run("list_characters", {})) as Array<{ slug: string }>;
    expect(after.map((entry) => entry.slug)).not.toContain("okon-the-editor");
    await expect(run("get_character", { slug: "okon-the-editor" })).rejects.toMatchObject({ status: 404 });
    expect(await run("get_character", { slug: "okon-the-editor" }, null)).toMatchObject({ name: "Okon" });

    const reports = OPERATIONS.find((operation) => operation.name === "operator_list_reports")!;
    await expect(reports.run(base, {})).rejects.toMatchObject({ status: 403 });
    const [report] = (await reports.run({ ...base, ...owner }, {})) as Array<{ id: string }>;
    await OPERATIONS.find((operation) => operation.name === "operator_resolve_report")!.run({ ...base, ...owner }, { id: report!.id, outcome: "hidden" });
    await expect(run("get_character", { slug: "lumen" }, null)).rejects.toMatchObject({ status: 404 });
  });

  it("lets a person report what they made, and those who decide open it until they have", async () => {
    const run = (name: string, input: Record<string, unknown>, as: Partial<Context> = { account: adam, sender: { id: adam.user.id, workspaceId: null, key: null } }) => OPERATIONS.find((operation) => operation.name === name)!.run({ ...base, ...as }, input);
    const [made] = (await run("search_library", { kind: "image" })) as Array<{ id: string }>;
    await expect(run("report_result", { id: made!.id, reason: "sexual" }, { sender: null })).rejects.toMatchObject({ status: 403, code: "account_required" });
    await expect(run("report_result", { id: made!.id, reason: "rude" })).rejects.toMatchObject({ status: 400 });
    await expect(run("report_result", { id: "med_nobody", reason: "sexual" })).rejects.toMatchObject({ status: 404 });
    const report = (await run("report_result", { id: made!.id, reason: "sexual", note: "  Not what I asked for " })) as { id: string };
    expect(report).toMatchObject({ kind: "image", reason: "sexual", note: "Not what I asked for", state: "open" });
    expect(report).not.toHaveProperty("prompt");

    const waiting = async (as: Partial<Context>) => ((await run("operator_status", {}, { ...owner, ...as })) as { attention: Array<{ kind: string; count: number | null }> }).attention.find((entry) => entry.kind === "reports_waiting")?.count ?? 0;
    expect(await waiting({ operatorDevice: { id: "opd_1" } as never })).toBe(await waiting({}));

    await expect(run("operator_list_result_reports", {})).rejects.toMatchObject({ status: 403 });
    expect(await run("operator_list_result_reports", {}, seat("viewer"))).toEqual([expect.objectContaining({ id: report.id, prompt: null, image: null })]);
    expect(await run("operator_list_result_reports", {}, seat("member"))).toEqual([expect.objectContaining({ id: report.id, prompt: "What it was made from", image: `/console/${report.id}` })]);
    // A phone is given where the file is, for as long as the report is open.
    expect(await run("operator_open_reported_result", { id: report.id }, owner)).toEqual({ address: "/file" });
    // Looking needs a role and is still no change: it asks for no fresh sign-in, and Activity has nothing to say of it.
    const look = (as: Partial<Context>) => runOperation(OPERATIONS.find((operation) => operation.name === "operator_open_reported_result")!, { ...base, ...as, signInStale: true }, { id: report.id }, null);
    const written = (await audit.list(100)).length;
    expect(await look(owner)).toEqual({ address: "/file" });
    await expect(look(seat("viewer"))).rejects.toMatchObject({ status: 403 });
    expect(await audit.list(100)).toHaveLength(written);
    await expect(run("operator_open_reported_result", { id: report.id })).rejects.toMatchObject({ status: 403 });
    await expect(run("operator_resolve_result_report", { id: report.id, outcome: "hidden" }, owner)).rejects.toMatchObject({ status: 400 });
    expect(await run("operator_resolve_result_report", { id: report.id, outcome: "removed" }, owner)).toMatchObject({ state: "removed" });
    expect(removeResult).toHaveBeenCalledOnce();
    await expect(run("operator_open_reported_result", { id: report.id }, owner)).rejects.toMatchObject({ status: 404 });
  });

  it("lets a person report a reply, which those who decide can read until they have, and never delete", async () => {
    const run = (name: string, input: Record<string, unknown>, as: Partial<Context> = { account: adam, sender: { id: adam.user.id, workspaceId: null, key: null } }) => OPERATIONS.find((operation) => operation.name === name)!.run({ ...base, ...as }, input);
    // One the instance no longer has, so the words are the device's.
    const reply = { id: "conv_gone", message_id: "msg_2", reason: "hateful", text: "Something unkind", asked: "Plan a chase" };
    await expect(run("report_reply", reply, { sender: null })).rejects.toMatchObject({ status: 403, code: "account_required" });
    await expect(run("report_reply", { ...reply, text: undefined })).rejects.toMatchObject({ status: 404 });
    const report = (await run("report_reply", reply)) as { id: string };
    expect(report).toMatchObject({ kind: "reply", reason: "hateful", state: "open" });
    expect(report).not.toHaveProperty("reply");
    const seen = async (as: Partial<Context>) => ((await run("operator_list_result_reports", {}, as)) as Array<{ id: string }>).find((entry) => entry.id === report.id);
    expect(await seen(seat("viewer"))).toMatchObject({ reply: null, prompt: null });
    expect(await seen(seat("member"))).toMatchObject({ reply: "Something unkind", prompt: "Plan a chase" });
    await expect(run("operator_open_reported_result", { id: report.id }, owner)).rejects.toMatchObject({ status: 404 });
    await expect(run("operator_resolve_result_report", { id: report.id, outcome: "removed" }, owner)).rejects.toMatchObject({ status: 400 });
    expect(await run("operator_resolve_result_report", { id: report.id, outcome: "dismissed" }, owner)).toMatchObject({ state: "dismissed" });
    expect(await run("get_result_report", { id: report.id })).toMatchObject({ state: "dismissed" });
  });

  it("gives an operator each month's statement, and says when there is none", async () => {
    const run = (name: string, input: Record<string, unknown>, as: Partial<Context> = owner) => OPERATIONS.find((operation) => operation.name === name)!.run({ ...base, ...as }, input);
    vi.stubEnv("MOCK_ONLY", "1");
    // The middle of a month, since last month's statement isn't ready in the first hours of this one.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date().setUTCDate(15) });
    const { months, earlier } = (await run("operator_list_statements", { months: 2 })) as { months: Array<{ month: string; spent_cents: number }>; earlier: boolean };
    expect([months.length, earlier]).toEqual([2, true]);
    expect(await run("operator_get_statement", { month: months[1]!.month })).toMatchObject({ open: false, spent_cents: months[1]!.spent_cents });
    await expect(run("operator_get_statement", { month: "soon" })).rejects.toMatchObject({ status: 404 });
    for (const name of ["operator_list_statements", "operator_get_statement"]) await expect(run(name, { month: "2026-11" }, {})).rejects.toMatchObject({ status: 403 });
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("tells a person who has too many reports open, in words an app can show", async () => {
    const sender = { id: "usr_flood", workspaceId: null, key: null };
    const send = (index: number) => OPERATIONS.find((operation) => operation.name === "report_reply")!.run({ ...base, account: adam, sender }, { id: "conv_gone", message_id: `msg_${index}`, reason: "spam", text: "Words" });
    for (let index = 0; index < 20; index++) await send(index);
    await expect(send(20)).rejects.toMatchObject({ status: 409, code: "too_many", message: expect.stringMatching(/^You have 20 reports waiting/) });
  });

  it("takes a report from an app with its key, for its own user, and lets it follow the decision", async () => {
    const run = (name: string, input: Record<string, unknown>, as: Partial<Context> = {}) => OPERATIONS.find((operation) => operation.name === name)!.run({ ...base, ...as }, input);
    const [made] = (await run("search_library", { kind: "video" })) as Array<{ id: string }>;
    const report = (await run("report_result", { id: made!.id, reason: "violent", end_user: " cust_81 " })) as { id: string };
    expect(report).toMatchObject({ state: "open", end_user: "cust_81" });
    expect(await run("operator_list_result_reports", {}, { ...owner, namesOf: async () => new Map([["usr_key", "Priya"]]) })).toEqual(expect.arrayContaining([expect.objectContaining({ id: report.id, end_user: "cust_81", sent_with: { name: "Card app", account_id: "usr_key", account_name: "Priya" } })]));
    await run("operator_resolve_result_report", { id: report.id, outcome: "dismissed" }, owner);
    expect(await run("get_result_report", { id: report.id })).toMatchObject({ state: "dismissed" });
    await expect(run("get_result_report", { id: report.id }, { sender: { id: adam.user.id, workspaceId: null, key: null } })).rejects.toMatchObject({ status: 404 });
  });

  it("creates a private character unless it's shared, and one for adults only just for someone who is shown those", async () => {
    const create = OPERATIONS.find((operation) => operation.name === "create_character")!;
    await expect(create.run(base, { name: "  ", description: "x", greeting: "y" })).rejects.toMatchObject({ status: 400 });
    await expect(create.run(base, { name: "A".repeat(41), description: "x", greeting: "y" })).rejects.toMatchObject({ status: 400 });
    const made = await create.run(base, { name: "Wren", description: "A sound recordist who hears everything.", greeting: "Quiet on set.", visibility: "public" });
    expect(made).toMatchObject({ name: "Wren", visibility: "public", mature: false, mine: true });

    const adult = { name: "Vesper", description: "Runs the late bar.", greeting: "Last orders.", visibility: "public", mature: true };
    await expect(create.run(base, adult)).rejects.toMatchObject({ status: 403, code: "adult_off" });
    const shown = { ...base, adultShown: async () => true };
    const vesper = (await create.run(shown, adult)) as { slug: string };
    expect(vesper).toMatchObject({ mature: true });
    // Its maker always finds it. Someone else does only while adult content is on for them.
    const get = OPERATIONS.find((operation) => operation.name === "get_character")!;
    const other = createApiClient({ env: { MOCK_ONLY: "1" }, provider, user: { id: "usr_demo_adam", name: "Jo Rivera" }, workspaceId: "wsp_northlight" });
    expect(await get.run(base, { slug: vesper.slug })).toMatchObject({ mature: true });
    await expect(get.run({ ...base, client: other }, { slug: vesper.slug })).rejects.toMatchObject({ status: 404 });
    expect(await get.run({ ...shown, client: other }, { slug: vesper.slug })).toMatchObject({ name: "Vesper" });
  });
  it("changes and deletes a person's own character, and says how they look", async () => {
    const run = (name: string, input: Record<string, unknown>) => OPERATIONS.find((operation) => operation.name === name)!.run(base, input);
    const made = (await run("create_character", { name: "Sable", description: "A stunt rider.", greeting: "Helmet on.", look: "  A tall rider in scuffed red leathers. " })) as { slug: string; look: string };
    expect(made.look).toBe("A tall rider in scuffed red leathers.");
    expect(await run("update_character", { slug: made.slug, name: "Sable Reyes", visibility: "public" })).toMatchObject({ slug: made.slug, name: "Sable Reyes", visibility: "public", look: made.look });
    await expect(run("update_character", { slug: made.slug, look: "x".repeat(401) })).rejects.toMatchObject({ status: 400 });
    // Someone else's, and one that isn't there, are both nothing to change.
    await expect(run("update_character", { slug: "lumen", name: "Mine" })).rejects.toMatchObject({ status: 404 });
    await expect(run("delete_character", { slug: "lumen" })).rejects.toMatchObject({ status: 404 });
    expect(await run("delete_character", { slug: made.slug })).toEqual({ deleted: true });
    await expect(run("get_character", { slug: made.slug })).rejects.toMatchObject({ status: 404 });
    expect(OPERATIONS.find((operation) => operation.name === "delete_character")).toMatchObject({ method: "DELETE", mcp: false });
  });
  it("gives a character pictures, and says by code which rule turned one away", async () => {
    const phone: Context = { ...base, via: "device", account: adam, client: createApiClient({ env: { MOCK_ONLY: "1" }, provider, user: adam.user }) };
    const run = (name: string, input: Record<string, unknown>) => OPERATIONS.find((operation) => operation.name === name)!.run(phone, input);
    // A picture from the sample library counts as made here.
    const [picture] = ((await run("search_library", { kind: "image" })) as Array<{ id: string; image: string | null }>).filter((item) => item.image);
    const words = { name: "Sable", description: "A stunt rider.", greeting: "Helmet on." };
    await expect(run("create_character", { ...words, picture_ids: [picture!.id] })).rejects.toMatchObject({ status: 409, code: "rights_needed" });
    await expect(run("create_character", { ...words, picture_ids: "one" })).rejects.toMatchObject({ status: 400 });
    await expect(run("create_character", { ...words, picture_ids: ["med_nothing"], rights_confirmed: true })).rejects.toMatchObject({ status: 400, code: "invalid" });
    const made = (await run("create_character", { ...words, visibility: "public", picture_ids: [picture!.id], rights_confirmed: true })) as { slug: string; image: string; pictures: unknown[] };
    expect(made).toMatchObject({ image: picture!.image, pictures: [{ id: picture!.id, url: picture!.image }] });
    expect(await run("update_character", { slug: made.slug, picture_ids: [] })).toMatchObject({ image: null, pictures: [] });
    // A file for a character is asked for by its purpose, and only a picture can be one.
    expect(await run("request_upload", { kind: "image", name: "face.png", content_type: "image/png", size_bytes: 2048, purpose: "character" })).toMatchObject({ method: "PUT" });
    await expect(run("request_upload", { kind: "video", name: "walk.mp4", content_type: "video/mp4", size_bytes: 2048, purpose: "character" })).rejects.toMatchObject({ status: 415, code: "unsupported_type" });
  });
  it("writes memories and makes vectors for a device to keep, and takes what it remembers with a message", async () => {
    const run = (name: string, input: Record<string, unknown>) => OPERATIONS.find((operation) => operation.name === name)!.run({ ...base, account: adam }, input);
    expect(await run("extract_memories", { messages: [{ role: "user", text: "I prefer handheld shots in natural light." }, { role: "agent", text: "Noted." }] })).toEqual([{ text: "Likes handheld shots in natural light.", importance: 5 }]);
    // What the device already keeps isn't written again.
    expect(await run("extract_memories", { messages: [{ role: "user", text: "I prefer handheld shots in natural light." }], known: ["Likes handheld shots in natural light."] })).toEqual([]);
    await expect(run("extract_memories", { messages: [{ role: "agent", text: "Here is your shot." }] })).rejects.toMatchObject({ status: 400, code: "invalid_memory_request" });
    await expect(run("extract_memories", {})).rejects.toMatchObject({ status: 400, code: "invalid_memory_request" });

    const made = (await run("embed_texts", { texts: ["handheld shots", "natural light"] })) as { model: string; dimensions: number; vectors: string[] };
    expect(made).toMatchObject({ model: "sample-words-256", dimensions: 256 });
    expect(made.vectors.map((vector) => atob(vector).length)).toEqual([256, 256]);
    expect(await run("embed_texts", { texts: [] })).toEqual({ model: "sample-words-256", dimensions: 256, vectors: [] });
    await expect(run("embed_texts", { texts: Array.from({ length: 17 }, () => "a") })).rejects.toMatchObject({ status: 400, code: "invalid_memory_request" });
    await expect(run("embed_texts", { texts: "handheld" })).rejects.toMatchObject({ status: 400, code: "invalid_memory_request" });

    // A message carries memories to the agent, and the conversation it answers with has none of them.
    const created = await run("create_conversation", { text: "A fox crosses a frozen lake, slow tracking shot", memories: ["Prefers handheld shots in natural light.", 7] });
    expect(JSON.stringify(created)).not.toContain("handheld");
    expect(JSON.stringify(await run("send_message", { id: (created as { id: string }).id, text: "Slower", memories: ["Prefers handheld shots in natural light."] }))).not.toContain("handheld");

    expect(await run("update_preferences", { makeMemories: false })).toMatchObject({ memory: true, makeMemories: false });
    expect(await run("update_preferences", { memory: false, makeMemories: true })).toMatchObject({ memory: false, makeMemories: true });
    await expect(run("update_preferences", { memory: "off" })).rejects.toMatchObject({ status: 400, code: "invalid_preference" });
    expect(await run("update_preferences", { memory: true })).toMatchObject({ memory: true, makeMemories: true });
  });
  it("keeps adult content off phones, and deletes an account with everything the instance holds for it", async () => {
    const run = (name: string, input: Record<string, unknown>, account: Account | null = adam) => OPERATIONS.find((operation) => operation.name === name)!.run({ ...base, account }, input);
    expect(await run("get_preferences", {})).toEqual({ ageConfirmed: false, adultContent: false, confirmBeforeSpending: true, enterSends: true, defaultAspect: "16:9", defaultDuration: 5, memory: true, makeMemories: true });
    expect(await run("update_preferences", { defaultAspect: "9:16", defaultDuration: 10 })).toMatchObject({ defaultAspect: "9:16", defaultDuration: 10 });
    // A setting there isn't, or a value one can't take, is refused by name and nothing is changed.
    await expect(run("update_preferences", { saveChats: false })).rejects.toMatchObject({ status: 400, code: "invalid_preference", message: "There is no setting called saveChats." });
    await expect(run("update_preferences", { enterSends: "no" })).rejects.toMatchObject({ status: 400, code: "invalid_preference" });
    await expect(run("update_preferences", { defaultAspect: "4:3" })).rejects.toMatchObject({ status: 400, code: "invalid_preference" });
    await expect(run("update_preferences", { confirmBeforeSpending: false, defaultDuration: 7 })).rejects.toMatchObject({ status: 400, code: "invalid_preference" });
    expect(await run("get_preferences", {})).toMatchObject({ confirmBeforeSpending: true, defaultDuration: 10 });
    await expect(run("update_preferences", { adultContent: true })).rejects.toMatchObject({ status: 403, code: "web_only" });
    // On the web it still needs a confirmed age.
    await expect(run("update_preferences", { adultContent: true }, { ...adam, deviceId: null })).rejects.toMatchObject({ status: 400, code: "invalid_preference" });
    expect(await run("update_preferences", { ageConfirmed: true, adultContent: true }, { ...adam, deviceId: null })).toMatchObject({ adultContent: true });
    expect(await run("get_account", {})).toMatchObject({ plans: expect.any(Array), provider: { features: expect.any(Object) } });
    expect(await run("get_chat_availability", {}, null)).toEqual({ available: true, memory: { extract: true, embeddings: true } });
    expect(await OPERATIONS.find((operation) => operation.name === "get_chat_availability")!.run({ ...base, account: null, chatAvailability: async () => ({ available: false, memory: { extract: false, embeddings: false } }) }, {})).toEqual({ available: false, memory: { extract: false, embeddings: false } });
    expect(await run("get_privacy", {}, null)).toMatchObject({ retains_chats: true, tiers: expect.arrayContaining([expect.objectContaining({ name: "Verified compute", status: "Planned, not available" })]) });

    await expect(run("delete_account", {}, null)).rejects.toMatchObject({ status: 403, code: "account_required" });
    await desk.block(adam.user.id, (await run("get_character", { slug: "juno-live" })) as never);
    expect(await run("delete_account", {})).toEqual({ deleted: true });
    expect(devices.revokeAll).toHaveBeenCalledWith(adam.user.id);
    // The keys they made go with the account.
    expect(forgetApiKeys).toHaveBeenCalledWith(adam.user.id);
    expect(agents.endAll).toHaveBeenCalledWith(adam.user.id);
    expect(forgetInvitation).toHaveBeenCalledWith(adam.user.id);
    expect((await desk.visible(adam.user.id))({ slug: "juno-live", author: "relay-club", mine: false } as never)).toBe(true);
    expect(await provider.identity.getUser(adam.user.id)).toBeNull();
  });
});

describe("an app's own customers", () => {
  const account = "shared-key-studio";
  const shared = { ...base, sender: { id: account, workspaceId: null, key: "Website" }, client: createApiClient({ env: { MOCK_ONLY: "1" }, user: { id: account, name: "Website" }, provider: createMockProvider() }) };
  const run = (name: string, input: Record<string, unknown> = {}, context: Context = shared) => runOperation(OPERATIONS.find((operation) => operation.name === name)!, context, input, null);

  it("are named on a job, costed apart, and forgotten", async () => {
    await run("run_capability", { app: "text-to-image", request: { prompt: "A lighthouse" }, customer: "team-1" });
    await run("run_capability", { app: "text-to-image", request: { prompt: "A lighthouse" } });
    const costs = async () => ((await run("get_customer_costs")) as CustomerCosts).customers;
    expect(await costs()).toEqual(expect.arrayContaining([expect.objectContaining({ account_id: account, customer: "team-1", jobs: 1 }), expect.objectContaining({ account_id: account, customer: null, jobs: 1 })]));
    expect(await costs()).toHaveLength(2);
    expect(((await run("operator_customer_costs", {}, { ...base, ...owner })) as CustomerCosts).customers).toEqual(expect.arrayContaining([expect.objectContaining({ account_id: account, customer: "team-1" })]));
    expect(await run("forget_customer", { customer: "team-1" })).toEqual({ deleted: true });
    expect(await costs()).toEqual([expect.objectContaining({ customer: null, jobs: 2 })]);
  });

  it("are a shared key's alone, and an id", async () => {
    const job = { app: "text-to-image", request: { prompt: "A lighthouse" } };
    await expect(run("run_capability", { ...job, customer: "team-1" }, base)).rejects.toMatchObject({ status: 400, code: "shared_key_required" });
    await expect(run("create_generation", { kind: "image", app: "text-to-image", prompt: "x", customer: "team-1" }, base)).rejects.toMatchObject({ status: 400, code: "shared_key_required" });
    await expect(run("run_capability", { ...job, customer: "Ada Lovelace" })).rejects.toMatchObject({ status: 400, code: "invalid_customer" });
    for (const [name, input] of [["get_customer_costs", {}], ["forget_customer", { customer: "team-1" }]] as const) await expect(run(name, input, base)).rejects.toMatchObject({ status: 403, code: "shared_key_required" });
  });

  it("can't be changed on a request that is sent again", async () => {
    const asked = { kind: "image", app: "text-to-image", prompt: "A pier", customer: "team-1", operation_ref: "order-1" };
    const { id } = (await run("create_generation", asked)) as { id: string };
    expect(await run("create_generation", asked)).toMatchObject({ id });
    await expect(run("create_generation", { ...asked, customer: "team-2" })).rejects.toMatchObject({ code: "operation_ref_conflict" });
  });
});
