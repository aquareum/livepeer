import { memoryStorage } from "@livepeer/storage/memory";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApiClient, createCharacters, createMediaStore, memoryCharacterStore, memoryGenerations, memoryUploadRecords, memoryWorkspaceJobs, mockProvider, driveUnasked, runGenerationRound, startTheLine, feeAmount, EngineError, GIVE_BACKS_A_DAY, OutcomeUnknown, type GenerationRequest } from "../index";
import type { AsyncJob } from "../live/engine";
import { createPreferences, memoryPreferenceStore } from "../preferences";
import { appProfile } from "./profiles";
import { knownProfile } from "./session";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7]).toString("base64");
const ENVELOPE = JSON.stringify({ model: { name: "flux" }, endpoints: { images: { profile: "openai.images.v1" } } });
const request: GenerationRequest = { kind: "image", app: "text-to-image", prompt: "A lighthouse at dusk, low sun behind it", aspect: "1:1", duration_seconds: null, resolution: null };

type Job = AsyncJob & { ref: string; body: string };
type Answer = { status: number; body?: unknown; headers?: Record<string, string> };

/** An engine that queues jobs, as its contract says: idempotent by reference, and cancelled only while queued. */
function engine() {
  const jobs = new Map<string, Job>();
  const asked: string[] = [];
  const state = { sessions: [] as string[], model: "running", unopened: null as Partial<AsyncJob> | null, prices: {} as Record<string, string>, says: "reply\nHello.", available: "1.00", status: "active", cost: { status: "observed", fees: { fee_usd: "0.0199" } } as unknown, unit: "fixed", result: JSON.stringify({ created: 1, data: [{ b64_json: PNG }] }), override: null as ((method: string, path: string) => Answer | "lost" | "lost after" | null) | null };
  const submits: string[] = [];
  const handle = (method: string, path: string, body: string, auth: string | null): Answer => {
    if (path === "/v1/offerings") return { status: 200, body: [{ app: "chat", modes: ["single-shot"], rate_low: null, rate_high: null, rate_status: "available", stale: false, runner_count: 1, ready_count: 1, observed_at: "" }, { app: "text-to-image", modes: ["single-shot"], rate_low: null, rate_high: { amount: "1", currency: "wei", unit: state.unit, price_usd: "0.02", source: "orchestrator", observed_at: "", observed_by: "" }, rate_status: "available", stale: false, runner_count: 1, ready_count: 1, observed_at: "" }, ...state.sessions.map((app) => ({ app, modes: ["persistent"], rate_low: null, rate_high: { amount: "1", currency: "wei", unit: "fixed", price_usd: state.prices[app] ?? "0.02", source: "orchestrator", observed_at: "", observed_by: "" }, rate_status: "available", stale: false, runner_count: 1, ready_count: 1, observed_at: "" }))] };
    if (path === "/made") return { status: 200, body: "\u0000\u0000\u0000\u0018ftypmp42" };
    // A job's cost is an operator's to read too, with the reader token.
    if (auth !== "Bearer lpk_adam" && auth !== "Bearer lpk_north" && !(auth === "Bearer reader" && path.endsWith("/cost"))) return { status: 401, body: { error: "no" } };
    if (path === "/v1/allowance") return { status: 200, body: { allocation_id: "a", status: state.status, granted: { amount: "5", currency: "USD" }, spent: { amount: "4", currency: "USD" }, available: { amount: state.available, currency: "USD" } } };
    if (path === "/v1/jobs" && method === "POST") {
      if (!body.includes('"mode":"async"')) return { status: 200, body: { choices: [{ message: { content: state.says } }] } };
      submits.push(body);
      const ref = (JSON.parse(body) as { operation_ref: string }).operation_ref;
      const known = [...jobs.values()].find((job) => job.ref === ref);
      if (known) return known.body === body ? { status: 200, body: known } : { status: 409, body: { error: "conflict", code: "operation_conflict" } };
      const job: Job = { id: `job-${jobs.size + 1}`, ref, body, state: "queued", attempts: [], failure: null, result: null, created_at: "", started_at: null, completed_at: null };
      jobs.set(job.id, job);
      return { status: 202, body: job };
    }
    if (path === "/v1/sessions" && method === "POST") {
      submits.push(body);
      const ref = (JSON.parse(body) as { operation_ref: string }).operation_ref;
      const known = [...jobs.values()].find((job) => job.ref === ref);
      if (known) return { status: 200, body: { id: known.id, state: "closed" }, headers: { "idempotent-replayed": "true" } };
      const job: Job = { id: `job-${jobs.size + 1}`, ref, body, state: "running", attempts: [{ payment_sent: true }], failure: null, result: null, created_at: "", started_at: null, completed_at: null };
      jobs.set(job.id, job);
      if (state.unopened) {
        Object.assign(job, state.unopened);
        return { status: 503, body: { code: "job_failed" }, headers: { "livepeer-job-id": job.id, "retry-after": "5" } };
      }
      return { status: 201, body: { id: job.id, state: "open" } };
    }
    const job = jobs.get(path.split("/")[3] ?? "");
    if (!job) return { status: 404, body: { error: "no job" } };
    if (path.startsWith("/v1/sessions/")) {
      if (path.endsWith("/close")) Object.assign(job, { state: "succeeded", completed_at: "2026-11-30T12:00:20.000Z" });
      if (path.endsWith("/app/generate")) return { status: 202, body: { state: state.model } };
      if (path.endsWith("/app/result")) return { status: 200, body: { url: "https://cdn.example/made", model_id: "m" } };
      return { status: 200, body: { id: job.id, state: job.state === "running" ? "open" : "closed" } };
    }
    if (path.endsWith("/cost")) return { status: 200, body: state.cost };
    if (path.endsWith("/cancel")) {
      if (job.state !== "queued") return { status: 409, body: { error: "running", code: "job_not_queued" } };
      Object.assign(job, { state: "failed", failure: { kind: "abandoned", reason: "cancelled", message: "" } });
      return { status: 200, body: job };
    }
    if (path.endsWith("/result")) return { status: 200, body: state.result };
    return { status: 200, body: job };
  };
  vi.stubGlobal("fetch", vi.fn(async (url: URL | string, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    const method = init?.method ?? "GET";
    asked.push(`${method} ${path}`);
    const forced = state.override?.(method, path) ?? null;
    if (forced === "lost") throw new TypeError("fetch failed");
    const answer = forced && forced !== "lost after" ? forced : handle(method, path, String(init?.body ?? ""), new Headers(init?.headers).get("authorization"));
    if (forced === "lost after") throw new TypeError("fetch failed");
    return new Response(typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body), { status: answer.status, headers: answer.headers ?? {} });
  }));
  return { jobs, asked, submits, state };
}

function setup() {
  const fake = engine();
  const generations = memoryGenerations();
  const storage = memoryStorage();
  const media = createMediaStore({ records: memoryUploadRecords(), storage });
  const runners = { list: [{ metadata: ENVELOPE as string | null }] };
  const client = (more: Parameters<typeof createApiClient>[0] = {}) =>
    createApiClient({ env: {}, engine: { url: "https://engine.example" }, builderKey: "lpk_adam", user: { id: "usr_real_adam", name: "Adam" }, generations, media, describeProfile: async (app) => appProfile(app, runners.list), pricing: { creditsPerUsd: 100, default: 1.3 }, ...more });
  const api = client();
  const later = (ms = 1500) => vi.advanceTimersByTime(ms);
  const finish = (id: string, change: Partial<AsyncJob>) => Object.assign(fake.jobs.get(id) as Job, change);
  return { ...fake, api, client, generations, storage, runners, later, finish };
}
const succeeded: Partial<AsyncJob> = { state: "succeeded", started_at: "2026-11-30T12:00:01.000Z", completed_at: "2026-11-30T12:00:05.000Z", result: { storage: "stored", expires_at: "2026-12-07T12:00:05.000Z" } };

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date("2026-11-30T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a picture, as a real job", () => {
  it("is queued with the person's key, followed, and copied into their library", async () => {
    const { api, jobs, submits, later, finish, storage } = setup();
    const made = await api.createGeneration(request);
    expect(made.source).toBe("live");
    expect(made.data).toMatchObject({ state: "queued", progress: null, credits_charged: 2, credits_final: false, failure: null, media_id: null, image: null });
    expect(JSON.parse(submits[0] ?? "")).toEqual({ app: "text-to-image", path: "/v1/images/generations", method: "POST", mode: "async", payload: { model: "flux", prompt: request.prompt, n: 1, size: "1024x1024", response_format: "b64_json" }, timeout_s: 120, max_attempts: 2, operation_ref: made.data.id });

    later();
    finish("job-1", { state: "running", started_at: "2026-11-30T12:00:01.000Z" });
    expect((await api.getGeneration(made.data.id)).data?.state).toBe("running");

    later();
    finish("job-1", succeeded);
    const done = (await api.getGeneration(made.data.id)).data;
    expect(done).toMatchObject({ state: "succeeded", credits_charged: 2, credits_final: true });
    expect(done?.image).toBe(`/api/media/${done?.media_id}`);
    expect(storage.keys()).toEqual([`generated/${made.data.id}`]);

    const library = (await api.listMedia()).data;
    expect(library).toMatchObject([{ id: done?.media_id, source: "generation", kind: "image", app: "text-to-image", prompt: request.prompt, title: "A lighthouse at dusk, low sun…", image: done?.image }]);
    expect((await api.listGenerations({ open: true })).data).toEqual([]);
    expect((await api.deleteMedia(done?.media_id ?? "")).data).toBe(true);
    expect(storage.keys()).toEqual([]);
    // The words it was asked for in go with it.
    expect((await api.listGenerations()).data).toEqual([]);
    expect(jobs.size).toBe(1);
  });

  it("keeps which API key started it, and none for a signed-in person", async () => {
    const { api, client, generations, submits } = setup();
    const signedIn = await api.createGeneration(request);
    const byKey = await client({ apiKeyId: "key_cli" }).createGeneration({ ...request, prompt: "A harbour at dawn" });
    expect((await generations.get(signedIn.data.id))?.api_key_id).toBeNull();
    expect((await generations.get(byKey.data.id))?.api_key_id).toBe("key_cli");
    // The engine is told nothing about the key: the job is the person's.
    expect(submits.join("")).not.toContain("key_cli");
  });

  it("is asked about at most once a second, and never once it has ended", async () => {
    const { api, asked, later, finish } = setup();
    const { id } = (await api.createGeneration(request)).data;
    await Promise.all([api.getGeneration(id), api.getGeneration(id)]);
    expect(asked.filter((entry) => entry === "GET /v1/jobs/job-1")).toHaveLength(0);
    later();
    finish("job-1", { state: "failed", failure: { kind: "runner_error", message: "boom" } });
    await api.getGeneration(id);
    later();
    await api.getGeneration(id);
    expect(asked.filter((entry) => entry === "GET /v1/jobs/job-1")).toHaveLength(1);
  });

  it("is copied once, however many ask at the moment it finishes", async () => {
    const { api, asked, later, finish } = setup();
    const { id } = (await api.createGeneration(request)).data;
    later();
    finish("job-1", succeeded);
    await Promise.all([api.getGeneration(id), api.getGeneration(id), api.listGenerations()]);
    expect(asked.filter((entry) => entry.endsWith("/result"))).toHaveLength(1);
    expect((await api.listMedia()).data).toHaveLength(1);
  });

  it("says how long such a job usually takes, once some have finished", async () => {
    const { api, later, finish } = setup();
    const first = (await api.createGeneration(request)).data;
    expect(first.typical_seconds).toBeNull();
    later();
    finish("job-1", succeeded);
    await api.getGeneration(first.id);
    expect((await api.createGeneration(request)).data.typical_seconds).toBe(4);
  });
});

describe("what the network does to it", () => {
  it("never makes a second job when the answer to the first submit is lost", async () => {
    const { api, state, jobs, submits, later, finish } = setup();
    state.override = (method, path) => (method === "POST" && path === "/v1/jobs" ? "lost after" : null);
    const made = (await api.createGeneration(request)).data;
    expect(made.state).toBe("queued");
    state.override = null;
    later();
    await api.getGeneration(made.id);
    expect(submits[0]).toBe(submits[1]);
    expect(jobs.size).toBe(1);
    finish("job-1", succeeded);
    later();
    expect((await api.getGeneration(made.id)).data?.state).toBe("succeeded");
  });

  it("is private to whoever asked for it in a workspace, and is followed with the workspace's key", async () => {
    const { client, later, finish, generations } = setup();
    const inside = { workspaceId: "wsp_north", builderKey: "lpk_north" };
    const members = ["usr_real_adam", "usr_rae"].map((user_id) => ({ workspace_id: "wsp_north", user_id, name: user_id, email: null, role: "admin" as const, joined_at: "2026-11-30T12:00:00Z" }));
    const mock = mockProvider();
    const provider = { ...mock, workspaces: { ...mock.workspaces, get: async () => null, listMembers: async () => members } };
    const adam = client({ ...inside, provider });
    const rae = client({ ...inside, provider, user: { id: "usr_rae", name: "Rae" } });
    const made = (await adam.createGeneration(request, "same-name")).data;
    const hers = (await rae.createGeneration(request, "same-name")).data;
    expect(hers.id).not.toBe(made.id);
    expect((await rae.getGeneration(made.id)).data).toBeNull();
    expect((await rae.listGenerations()).data.map(({ id }) => id)).toEqual([hers.id]);
    later();
    finish("job-1", succeeded);
    const keys: string[] = [];
    await runGenerationRound({ store: generations, media: { keepMade: async () => ({ id: "med_1" }) } as never, engineUrl: "https://engine.example", keyOf: async (payer) => (keys.push(payer), "lpk_north"), reader: undefined, topUp: undefined, now: () => Date.now() + 10 * 60_000 });
    expect(new Set(keys)).toEqual(new Set(["wsp_north"]));
  });

  it("holds someone to what they may spend in a workspace, and gives back what never started", async () => {
    const { client, state } = setup();
    const jobs = memoryWorkspaceJobs({ wsp_north: ["usr_real_adam", "usr_rae"] });
    const member = (user_id: string, name: string, role: "owner" | "member") => ({ workspace_id: "wsp_north", user_id, name, email: null, role, joined_at: "2026-11-30T12:00:00Z" });
    const mock = mockProvider();
    const provider = { ...mock, workspaces: { ...mock.workspaces, get: async () => null, listMembers: async () => [member("usr_rae", "Rae", "owner"), member("usr_real_adam", "Adam", "member")] } };
    const adam = client({ workspaceId: "wsp_north", builderKey: "lpk_north", provider, workspaceJobs: jobs });
    await jobs.setLimit("wsp_north", "usr_real_adam", 5);

    state.override = (method, path) => (method === "POST" && path === "/v1/jobs" ? { status: 402, body: { error: "no allocation" } } : null);
    await expect(adam.createGeneration(request)).rejects.toMatchObject({ code: "insufficient_credits" });
    expect(await jobs.byMember("wsp_north", 100)).toEqual([]);

    state.override = null;
    const made = (await adam.createGeneration(request, "one")).data;
    expect((await adam.createGeneration(request, "one")).data.id).toBe(made.id);
    await adam.createGeneration(request, "two");
    expect(await jobs.byMember("wsp_north", 100)).toMatchObject([{ member_id: "usr_real_adam", credits: 4, jobs: 2 }]);
    expect((await adam.quoteGeneration(request)).data).toMatchObject({ credits: 2, affordable: false });
    await expect(adam.createGeneration(request, "three")).rejects.toThrow("you have 1 credit left to spend this month. Ask Rae to raise it. Nothing was started.");
    // Theirs is all a member is told of: what they used, and not what is left for everyone.
    expect((await adam.getUsage()).data.summary).toMatchObject({ credits: 4, jobs: 2 });
    expect((await adam.getCreditBalance()).data).toMatchObject({ withheld: true, credits: 0 });

    await jobs.setLimit("wsp_north", "usr_real_adam", 4);
    await expect(adam.runCapability("text-to-image", { prompt: "x" })).rejects.toThrow("You’ve reached your limit for this month.");
    await expect(client({ workspaceId: "wsp_north", builderKey: "lpk_north", provider, workspaceJobs: jobs, user: { id: "usr_rae", name: "Rae" } }).createGeneration(request)).resolves.toMatchObject({ source: "live" });
  });

  it("starts nothing, and keeps no record, when the engine is full or refuses", async () => {
    const { api, state, generations } = setup();
    const answers: Array<[Answer, object]> = [
      [{ status: 503, body: { error: "full" }, headers: { "Retry-After": "5" } }, { name: "GenerationRefused", code: "busy" }],
      [{ status: 402, body: { error: "no allocation" } }, { name: "GenerationRefused", code: "insufficient_credits" }],
      [{ status: 403, body: { error: "no" } }, { name: "EngineError", status: 403 }],
    ];
    for (const [answer, refusal] of answers) {
      state.override = (method, path) => (method === "POST" && path === "/v1/jobs" ? answer : null);
      await expect(api.createGeneration(request)).rejects.toMatchObject(refusal);
    }
    expect(await generations.list({ userId: "usr_real_adam", workspaceId: null }, { limit: 9 })).toEqual([]);
  });

  it("keeps the record when a 503 may not be the engine's own, since the job may be there", async () => {
    const { api, state } = setup();
    state.override = (method, path) => (method === "POST" && path === "/v1/jobs" ? { status: 503, body: "upstream" } : null);
    expect((await api.createGeneration(request)).data.state).toBe("queued");
  });

  it("tries the copy again when the result or storage doesn't answer", async () => {
    const { api, state, later, finish } = setup();
    const { id } = (await api.createGeneration(request)).data;
    later();
    finish("job-1", succeeded);
    state.override = (_method, path) => (path.endsWith("/result") ? "lost" : null);
    expect((await api.getGeneration(id)).data?.state).toBe("running");
    state.override = null;
    later();
    expect((await api.getGeneration(id)).data?.state).toBe("succeeded");
  });

  it("changes nothing when the engine can't be reached", async () => {
    const { api, state, later } = setup();
    const { id } = (await api.createGeneration(request)).data;
    later();
    state.override = () => "lost";
    expect((await api.getGeneration(id)).data?.state).toBe("queued");
  });
});

describe("how it can fail", () => {
  const cases: Array<[string, Partial<AsyncJob>, string, boolean]> = [
    ["a runner error, unpaid", { state: "failed", failure: { kind: "runner_error", message: "" } }, "failed", false],
    ["a runner error, paid", { state: "failed", failure: { kind: "runner_error", message: "", payment_sent: true } }, "failed", true],
    ["a failover that had paid before", { state: "failed", failure: { kind: "unreachable", message: "" }, attempts: [{ payment_sent: true }, { payment_sent: false }] }, "failed", true],
    ["nobody in time", { state: "failed", failure: { kind: "no_capacity", message: "" } }, "no_capacity", false],
    ["nobody at all", { state: "failed", failure: { kind: "no_offering", message: "" } }, "not_available", false],
    ["no allocation", { state: "failed", failure: { kind: "not_provisioned", message: "" } }, "insufficient_credits", false],
    ["an allowance that is spent", { state: "failed", failure: { kind: "payment", reason: "allowance_exhausted", message: "" } }, "insufficient_credits", false],
    ["a paused allocation", { state: "failed", failure: { kind: "payment", reason: "not_authorized", message: "" } }, "account_paused", false],
    ["an answer too large to store", { state: "failed", failure: { kind: "result_not_stored", message: "", payment_sent: true } }, "result_too_large", true],
    ["an uncertain end", { state: "uncertain", failure: { kind: "timeout", message: "" } }, "outcome_unknown", true],
  ];
  it.each(cases)("%s", async (_name, change, code, paid) => {
    const { api, state, later, finish } = setup();
    state.cost = { status: "pending", fees: { fee_usd: "0" } };
    const { id } = (await api.createGeneration(request)).data;
    later();
    finish("job-1", change);
    const failed = (await api.getGeneration(id)).data;
    expect(failed).toMatchObject({ state: "failed", failure: { code }, credits_final: !paid, credits_charged: paid ? 2 : 0, media_id: null });
    expect(failed?.failure?.message).toContain(paid ? "You may have been charged." : "Nothing was charged.");
  });

  it.each([
    ["gone from the engine", { status: 410, body: { error: "gone", code: "result_expired" } }],
    ["not a picture", { status: 200, body: JSON.stringify({ data: [{ b64_json: "aGVsbG8=" }] }) }],
  ])("a result that is %s is lost, and says it may have been charged", async (_name, answer) => {
    const { api, state, later, finish, storage } = setup();
    const { id } = (await api.createGeneration(request)).data;
    later();
    finish("job-1", succeeded);
    state.override = (_method, path) => (path.endsWith("/result") ? answer : null);
    expect((await api.getGeneration(id)).data).toMatchObject({ state: "failed", failure: { code: "result_lost" } });
    expect(storage.keys()).toEqual([]);
  });

  it("says nothing was charged once the engine says an unconfirmed job cost nothing", async () => {
    const { api, state, later, finish } = setup();
    const { id } = (await api.createGeneration(request)).data;
    later();
    finish("job-1", { state: "uncertain", failure: { kind: "runner_error", message: "" } });
    state.cost = { status: "none", fees: { fee_usd: "0" } };
    expect((await api.getGeneration(id)).data).toMatchObject({ failure: { code: "outcome_unknown", message: "We couldn’t confirm what happened. Nothing was charged." }, credits_charged: 0, credits_final: true });
  });

  it("shows what a failed job really cost once the engine knows", async () => {
    const { api, state, later, finish } = setup();
    const { id } = (await api.createGeneration(request)).data;
    later();
    finish("job-1", { state: "failed", failure: { kind: "runner_error", message: "", payment_sent: true } });
    state.cost = { status: "observed", fees: { fee_usd: "0.005" } };
    expect((await api.getGeneration(id)).data).toMatchObject({ credits_charged: 1, credits_final: true, failure: { message: "It didn’t work. 1 credit was charged." } });
  });

  it("says what an unconfirmed job took, as it was quoted, once the engine has settled it", async () => {
    const { api, state, later, finish } = setup();
    const { id } = (await api.createGeneration(request)).data;
    later();
    finish("job-1", { state: "uncertain", failure: { kind: "runner_error", message: "HTTP 502", payment_sent: true } });
    state.cost = { status: "pending", fees: { fee_usd: "0" } };
    expect((await api.getGeneration(id)).data).toMatchObject({ failure: { message: "We couldn’t confirm what happened. You may have been charged." }, credits_charged: 2, credits_final: false });
    // What a runner asking $0.02 was really paid on 30 November: the fee is in ether, and a hair over.
    state.cost = { status: "observed", fees: { fee_usd: "0.020020705496132274" } };
    expect((await api.getGeneration(id)).data).toMatchObject({ failure: { message: "We couldn’t confirm what happened. 2 credits were charged." }, credits_charged: 2, credits_final: true });
  });

  it("says one price for part of a cent where the owner pays: quoted, charged and enough to pay for", async () => {
    const { client, state, later, finish } = setup();
    const app = "storyboard/fal-flux-schnell";
    state.sessions = [`${app}--8mp`];
    state.prices = { [`${app}--8mp`]: "0.024" };
    state.available = "0.024";
    const api = client({ pricing: { creditsPerUsd: 100, default: 1, inDollars: true }, describeProfile: async (name) => knownProfile(name, []) });
    const wanted = { ...request, app };
    expect((await api.quoteGeneration(wanted)).data).toMatchObject({ credits: 2.4, affordable: true });
    const { id } = (await api.createGeneration(wanted)).data;
    later();
    finish("job-1", { ...succeeded, attempts: [{ payment_sent: true }] });
    // The fee is in ether, and comes back a hair over.
    state.cost = { status: "observed", fees: { fee_usd: "0.024024846595358728" } };
    expect((await api.getGeneration(id)).data).toMatchObject({ credits_charged: 2.4, credits_final: true });
    state.available = "0.0239";
    await expect(api.createGeneration(wanted)).rejects.toThrow("This costs $0.024 and the balance doesn't cover it.");
  });

  it("calls a fee of less than a credit one credit, as the quote does", async () => {
    const { api, state, later, finish } = setup();
    const { id } = (await api.createGeneration(request)).data;
    later();
    finish("job-1", { state: "failed", failure: { kind: "runner_error", message: "", payment_sent: true } });
    state.cost = { status: "observed", fees: { fee_usd: "0.000001" } };
    expect((await api.getGeneration(id)).data).toMatchObject({ credits_charged: 1, credits_final: true });
  });
});

describe("cancelling, limits and whose it is", () => {
  it("cancels one that is waiting, and not one a runner has", async () => {
    const { api, finish } = setup();
    const waiting = (await api.createGeneration(request)).data;
    expect((await api.cancelGeneration(waiting.id)).data).toMatchObject({ state: "failed", failure: { code: "cancelled" }, credits_charged: 0, credits_final: true });
    expect((await api.cancelGeneration(waiting.id)).data?.failure?.code).toBe("cancelled");
    const running = (await api.createGeneration(request)).data;
    finish("job-2", { state: "running" });
    await expect(api.cancelGeneration(running.id)).rejects.toMatchObject({ code: "already_started" });
  });

  it("refuses a fifth, a balance that is short and an account that is paused, before anything is sent", async () => {
    const { api, state, submits } = setup();
    state.available = "0.01";
    await expect(api.createGeneration(request)).rejects.toMatchObject({ code: "insufficient_credits" });
    state.available = "1.00";
    state.status = "paused";
    await expect(api.createGeneration(request)).rejects.toMatchObject({ code: "account_paused" });
    state.status = "active";
    expect(submits).toEqual([]);
    for (let index = 0; index < 4; index += 1) await api.createGeneration(request);
    await expect(api.createGeneration(request)).rejects.toMatchObject({ code: "too_many_in_progress" });
    expect(submits).toHaveLength(4);
  });

  it("lets a shared key have more open at once, and notes that its app wants to be told", async () => {
    const { client, generations } = setup();
    const noticeWanted = vi.fn(async () => true);
    const app = client({ openLimit: 6, noticeWanted });
    const made = (await app.createGeneration(request)).data;
    for (let index = 1; index < 6; index += 1) await app.createGeneration(request);
    await expect(app.createGeneration(request)).rejects.toMatchObject({ code: "too_many_in_progress", message: expect.stringContaining("6 things") as string });
    expect((await generations.get(made.id))?.notice_at).not.toBeNull();
    noticeWanted.mockResolvedValue(false);
    const quiet = (await client({ openLimit: 7, noticeWanted }).createGeneration(request)).data;
    expect((await generations.get(quiet.id))?.notice_at).toBeNull();
  });

  it("counts nothing that has ended, though nobody has asked about it since", async () => {
    const { api, later, finish, jobs } = setup();
    const made = [];
    for (let index = 0; index < 4; index += 1) made.push((await api.createGeneration(request)).data);
    later();
    for (const id of ["job-1", "job-2"]) finish(id, succeeded);
    expect((await api.createGeneration(request)).data.state).toBe("queued");
    expect((await api.listMedia()).data.map((item) => item.id).sort()).toEqual((await api.listGenerations()).data.flatMap((entry) => entry.media_id ?? []).sort());
    expect((await api.listMedia()).data).toHaveLength(2);
    // Two ended, so there is room for one more and no further.
    await api.createGeneration(request);
    await expect(api.createGeneration(request)).rejects.toMatchObject({ code: "too_many_in_progress" });
    expect(jobs.size).toBe(6);
  });

  it("is its own account's, and nobody else's", async () => {
    const { api, client } = setup();
    const { id } = (await api.createGeneration(request)).data;
    const other = client({ user: { id: "usr_real_rae", name: "Rae" } });
    expect((await other.getGeneration(id)).data).toBeNull();
    expect((await other.cancelGeneration(id)).data).toBeNull();
    expect((await other.listGenerations()).data).toEqual([]);
  });

  it("sends nothing on a guess", async () => {
    const { api, runners, submits } = setup();
    for (const list of [[], [{ metadata: null }], [{ metadata: ENVELOPE.replace("openai.images.v1", "fal.flux-schnell.v1") }]]) {
      runners.list = list;
      await expect(api.createGeneration(request)).rejects.toMatchObject({ name: "NotAvailable" });
    }
    expect(submits).toEqual([]);
  });

  it("makes nothing without the person's key, but still tells a guest the price", async () => {
    const { client, submits } = setup();
    const guest = createApiClient({ env: {}, engine: { url: "https://engine.example" }, generations: memoryGenerations(), describeProfile: async (app) => appProfile(app, [{ metadata: ENVELOPE }]) });
    expect((await guest.quoteGeneration(request)).data).toEqual({ credits: 2, approximate: false, affordable: false });
    await expect(guest.createGeneration(request)).rejects.toMatchObject({ name: "NotAvailable" });
    expect((await client({ env: { MOCK_ONLY: "1" } }).createGeneration(request)).source).toBe("mock");
    expect(submits).toEqual([]);
  });
});

describe("the price", () => {
  it("is what leaves the balance, with no markup, and the balance is the person's own allocation", async () => {
    const { api } = setup();
    expect((await api.quoteGeneration(request)).data).toEqual({ credits: 2, approximate: false, affordable: true });
    expect(await api.getCreditBalance()).toMatchObject({ source: "live", data: { credits: 100, allowance: { available: "1.00" } } });
  });

  it("is an estimate for an app priced by the second", async () => {
    const { api, state } = setup();
    state.unit = "seconds";
    expect((await api.quoteGeneration(request)).data).toEqual({ credits: 240, approximate: true, affordable: false });
  });
});

const FAILED_PAID: Partial<AsyncJob> = { state: "failed", attempts: [{ payment_sent: true }], failure: { kind: "runner_error", message: "boom", payment_sent: true } };

describe("with nobody watching", () => {
  function away() {
    const made = setup();
    const topped: Array<{ userId: string; amount: string; ref: string }> = [];
    const reported: string[] = [];
    const topUp = vi.fn(async (userId: string, amount: { amount: string }, ref: string) => {
      topped.push({ userId, amount: amount.amount, ref });
      return {} as never;
    });
    const media = createMediaStore({ records: memoryUploadRecords(), storage: made.storage });
    const round = (more: Partial<Parameters<typeof runGenerationRound>[0]> = {}) =>
      runGenerationRound({ store: made.generations, media, engineUrl: "https://engine.example", keyOf: async (userId) => (userId === "usr_real_adam" ? "lpk_adam" : null), reader: "reader", topUp, report: (message) => reported.push(message), ...more });
    return { ...made, topped, topUp, reported, round };
  }
  const MINUTE = 60_000;

  it("follows a job and copies what it made, with its owner's own key", async () => {
    const { api, generations, round, later, finish, storage, asked } = away();
    const { id } = (await api.createGeneration(request)).data;
    finish("job-1", succeeded);
    // Someone has only just asked about it, so it is left to them.
    expect(await round()).toEqual({ followed: 0, givenBack: 0, forgotten: 0 });
    later(MINUTE);
    expect((await round()).followed).toBe(1);
    expect(await generations.get(id)).toMatchObject({ state: "succeeded", settle_at: null });
    expect(storage.keys()).toEqual([`generated/${id}`]);
    later(MINUTE);
    expect((await round()).followed).toBe(0);
    expect(asked.filter((entry) => entry.endsWith("/result"))).toHaveLength(1);
  });

  it("copies once when two rounds run at the same moment", async () => {
    const { api, round, later, finish, asked } = away();
    await api.createGeneration(request);
    finish("job-1", succeeded);
    later(MINUTE);
    await Promise.all([round(), round()]);
    expect(asked.filter((entry) => entry.endsWith("/result"))).toHaveLength(1);
  });

  it("uses nobody else's key, and gives up past the time the engine keeps a result", async () => {
    const { api, generations, round, later, asked } = away();
    const { id } = (await api.createGeneration(request)).data;
    later(MINUTE);
    const before = asked.length;
    await round({ keyOf: async () => null });
    expect(asked).toHaveLength(before);
    expect((await generations.get(id))?.state).toBe("queued");
    later(9 * 24 * 60 * MINUTE);
    await round({ keyOf: async () => null });
    expect(await generations.get(id)).toMatchObject({ state: "failed", failure_code: "outcome_unknown", settle_at: null });
  });

  it("goes on to the rest when one of them fails, and starts nothing once its time is up", async () => {
    const { api, generations, round, later, finish, reported, state } = away();
    const first = (await api.createGeneration(request)).data;
    const second = (await api.createGeneration(request)).data;
    finish("job-2", succeeded);
    later(MINUTE);
    expect((await round({ budgetMs: 0 })).followed).toBe(0);
    let calls = 0;
    await round({ keyOf: async () => {
      calls += 1;
      if (calls === 1) throw new Error("the database is away");
      return "lpk_adam";
    } });
    expect(reported).toEqual([`${first.id}: Error`]);
    expect((await generations.get(second.id))?.state).toBe("succeeded");
    state.override = () => "lost";
    later(MINUTE);
    await round();
    expect((await generations.get(first.id))?.state).toBe("queued");
  });

  it("gives back what a failure cost, once, and says so", async () => {
    const { api, round, later, finish, topped, state, generations } = away();
    const { id } = (await api.createGeneration(request)).data;
    finish("job-1", FAILED_PAID);
    state.cost = { status: "pending", fees: { fee_usd: null } };
    later(MINUTE);
    await round();
    expect(topped).toEqual([]);
    state.cost = { status: "observed", fees: { fee_usd: "0.020114622927375474" }, billable: { fee_usd: "0" } };
    later(3 * MINUTE);
    expect((await round()).givenBack).toBe(1);
    later(3 * MINUTE);
    expect((await round()).givenBack).toBe(0);
    expect(topped).toEqual([{ userId: "usr_real_adam", amount: "0.020114622927375474", ref: `giveback-${id}` }]);
    expect((await generations.get(id))?.given_back_at).not.toBeNull();
    expect((await api.getGeneration(id)).data).toMatchObject({ credits_charged: 0, credits_final: true, failure: { code: "failed", message: "It didn’t work. What it cost was given back." } });
  });

  it("sends the same name again when it can't tell whether the last one was added", async () => {
    const { api, round, later, finish, topUp, generations } = away();
    const { id } = (await api.createGeneration(request)).data;
    finish("job-1", FAILED_PAID);
    topUp.mockRejectedValueOnce(new OutcomeUnknown(`giveback-${id}`));
    later(MINUTE);
    expect((await round()).givenBack).toBe(0);
    later(61 * MINUTE);
    topUp.mockRejectedValueOnce(new EngineError(409, "conflict", "operation_conflict"));
    expect((await round()).givenBack).toBe(1);
    expect(new Set(topUp.mock.calls.map((call) => call[2]))).toEqual(new Set([`giveback-${id}`]));
    expect((await generations.get(id))?.settle_at).toBeNull();
  });

  it("gives nothing back for one nobody can be sure of, one that cost nothing, or one that delivered", async () => {
    const { api, round, later, finish, topUp, state } = away();
    await api.createGeneration(request);
    finish("job-1", { ...FAILED_PAID, state: "uncertain" });
    await api.createGeneration(request);
    finish("job-2", { state: "failed", failure: { kind: "runner_error", message: "boom" } });
    later(MINUTE);
    await round();
    expect(topUp).not.toHaveBeenCalled();
    await api.createGeneration(request);
    finish("job-3", FAILED_PAID);
    state.cost = { status: "observed", fees: { fee_usd: "0.02" }, billable: { fee_usd: "0.02" } };
    later(MINUTE);
    await round();
    expect(topUp).not.toHaveBeenCalled();
  });

  it("gives back a result that was paid for, delivered and then lost", async () => {
    const { api, round, later, finish, topped, state } = away();
    await api.createGeneration(request);
    finish("job-1", succeeded);
    state.result = "not a picture";
    state.cost = { status: "observed", fees: { fee_usd: "0.02" }, billable: { fee_usd: "0.02" } };
    later(MINUTE);
    await round();
    expect(topped).toMatchObject([{ amount: "0.02" }]);
  });

  it("stops at the day's limit", async () => {
    const { api, round, later, finish, topped, reported } = away();
    for (let index = 1; index <= GIVE_BACKS_A_DAY + 1; index += 1) {
      await api.createGeneration(request);
      finish(`job-${index}`, FAILED_PAID);
      later(MINUTE);
      await round();
    }
    expect(topped).toHaveLength(GIVE_BACKS_A_DAY);
    expect(reported.at(-1)).toMatch(/limit/);
  });

  it.each([
    { whose: "a shared key", userId: "shared-key-app", shared: GIVE_BACKS_A_DAY + 2, given: GIVE_BACKS_A_DAY + 2 },
    { whose: "a shared key with no limit of its own set", userId: "shared-key-app", shared: undefined, given: GIVE_BACKS_A_DAY },
    { whose: "a shared key that is to be given nothing", userId: "shared-key-app", shared: 0, given: 0 },
    { whose: "a person, whatever a shared key has", userId: "usr_real_adam", shared: GIVE_BACKS_A_DAY + 2, given: GIVE_BACKS_A_DAY },
  ])("stops $whose at $given in a day", async ({ userId, shared, given }) => {
    const { client, round, later, finish, topped } = away();
    const api = client({ user: { id: userId, name: "App" } });
    const more = { keyOf: async () => "lpk_adam", ...(shared === undefined ? {} : { sharedGiveBacksADay: shared }) };
    for (let index = 1; index <= GIVE_BACKS_A_DAY + 3; index += 1) {
      await api.createGeneration(request);
      finish(`job-${index}`, FAILED_PAID);
      later(MINUTE);
      await round(more);
    }
    expect(topped.map((entry) => entry.userId)).toEqual(Array.from({ length: given }, () => userId));
  });

  it("forgets a failure, and its words, after thirty days", async () => {
    const { api, round, later, finish, generations } = away();
    const { id } = (await api.createGeneration(request)).data;
    finish("job-1", { state: "failed", failure: { kind: "runner_error", message: "boom" } });
    later(MINUTE);
    await round();
    later(29 * 24 * 60 * MINUTE);
    expect((await round()).forgotten).toBe(0);
    later(2 * 24 * 60 * MINUTE);
    expect((await round()).forgotten).toBe(1);
    expect(await generations.get(id)).toBeNull();
  });

  it("reads a fee as a top-up takes it", () => {
    expect(feeAmount("0.0200207")).toBe("0.0200207");
    expect(feeAmount("0.0200000000000000009")).toBe("0.02");
    expect(feeAmount("3")).toBe("3");
    for (const none of ["0", "0.000", "1E-7", "-1", "", null, undefined]) expect(feeAmount(none)).toBeNull();
  });
});

describe("a picture the agent makes", () => {
  const ask = { text: "a picture of a lighthouse at dusk", app: null, aspect: "16:9" as const, duration_seconds: 5 };
  async function said(api: ReturnType<typeof createApiClient>, id: string) {
    return vi.waitFor(async () => {
      const message = (await api.getConversation(id)).data?.messages[1];
      if (message?.role !== "agent" || message.state !== "done") throw new Error("still deciding");
      return message;
    });
  }

  it("draws a kept character from how they look, whatever the model decides to make", async () => {
    const { client, state, submits } = setup();
    const characters = createCharacters({ store: memoryCharacterStore() });
    const api = client({ characters });
    const wren = (await api.createCharacter({ name: "Wren", tagline: "", description: "Rides the last tram.", greeting: "Where to?", look: "A wiry woman in a yellow rain cape.", visibility: "private", mature: false })).data;
    state.says = "image\nCrossing a wet square at night, 35mm";
    const created = (await api.createConversation({ ...ask, text: "Wren crossing a wet square at night", character_slug: wren.slug })).data;
    expect(created.messages[0]).toMatchObject({ role: "user", cast: { slug: wren.slug, name: "Wren", image: null } });
    const message = await said(api, created.id);
    expect(message.generation_ids).toHaveLength(1);
    expect(JSON.parse(submits[0] ?? "")).toMatchObject({ app: "text-to-image", payload: { prompt: "Wren: A wiry woman in a yellow rain cape.\n\nCrossing a wet square at night, 35mm" } });
  });

  it("sends nothing when the character that was cast can't be cast any more", async () => {
    const { client, submits } = setup();
    const characters = createCharacters({ store: memoryCharacterStore() });
    const rae = client({ characters, user: { id: "usr_real_rae", name: "Rae" } });
    const shared = (await rae.createCharacter({ name: "Pike", tagline: "", description: "A ferryman.", greeting: "Mind the gap.", visibility: "public", mature: false })).data;
    const gone = /isn't available any more/;
    // Taken down by the operator: its owner still casts it, nobody else does.
    const down = { characters, charactersTakenDown: async () => [shared.slug] };
    await expect(client(down).createConversation({ ...ask, character_slug: shared.slug })).rejects.toThrow(gone);
    expect((await client({ ...down, user: { id: "usr_real_rae", name: "Rae" } }).createConversation({ ...ask, character_slug: shared.slug })).data.messages[0]).toMatchObject({ cast: { name: "Pike" } });
    // Made private, or deleted.
    await rae.updateCharacter(shared.slug, { visibility: "private" });
    await expect(client({ characters }).createConversation({ ...ask, character_slug: shared.slug })).rejects.toThrow(gone);
    await expect(client({ characters }).createConversation({ ...ask, character_slug: "nobody-aaaaaa" })).rejects.toThrow(gone);
    expect(submits.filter((body) => JSON.parse(body).app === "text-to-image")).toEqual([]);
  });

  it("is a real job, said with its price, and followed by its tile", async () => {
    const { api, state, submits, later, finish } = setup();
    state.says = "image\nA lighthouse at dusk, 35mm";
    const message = await said(api, (await api.createConversation(ask)).data.id);
    expect(message.text).toMatch(/^I've started the picture, for 2 credits\./);
    expect(message.steps.map((step) => step.app)).toEqual(["chat", "text-to-image"]);
    expect(JSON.parse(submits[0] ?? "")).toMatchObject({ app: "text-to-image", mode: "async", payload: { prompt: "A lighthouse at dusk, 35mm", size: "1280x720" } });
    const [id = ""] = message.generation_ids;
    expect((await api.getGeneration(id)).data?.state).toBe("queued");
    later();
    finish("job-1", succeeded);
    expect((await api.getGeneration(id)).data).toMatchObject({ state: "succeeded", request: { prompt: "A lighthouse at dusk, 35mm" } });
    expect((await api.listMedia()).data).toHaveLength(1);
  });

  it("says why in words when it is refused, and makes nothing", async () => {
    const { api, state, submits } = setup();
    state.says = "image\nA lighthouse";
    state.available = "0.01";
    const message = await said(api, (await api.createConversation(ask)).data.id);
    expect(message).toMatchObject({ generation_ids: [], text: expect.stringMatching(/balance doesn't cover it/) });
    expect(submits).toEqual([]);
  });

  it("is never offered where this instance doesn't know how to ask for one", async () => {
    const { api, state, submits, runners } = setup();
    runners.list = [{ metadata: null }];
    state.says = "image\nA lighthouse";
    const message = await said(api, (await api.createConversation(ask)).data.id);
    expect(message).toMatchObject({ generation_ids: [], text: expect.stringMatching(/Pictures aren't offered here/) });
    expect(submits).toEqual([]);
  });

  it("is never made up for someone with no key on an instance on the network", async () => {
    const { client, submits } = setup();
    const guest = client({ builderKey: undefined } as never);
    const { id } = (await guest.createConversation(ask)).data;
    vi.advanceTimersByTime(60_000);
    expect((await guest.getConversation(id)).data?.messages[1]).toMatchObject({ generation_ids: [] });
    expect(submits).toEqual([]);
  });
});

describe("a session, from the moment it opens", () => {
  const RAY = "storyboard/fal-ray-32-t2v";
  const video: GenerationRequest = { kind: "video", app: RAY, prompt: "A praying mantis on a Vespa on Mars", aspect: "16:9", duration_seconds: 5, resolution: "720p" };

  function opening(work: Array<Promise<void>> = []) {
    const made = setup();
    made.state.sessions = [RAY];
    const api = made.client({ describeProfile: async (app) => knownProfile(app, []), background: (job) => void work.push(job) });
    return { ...made, api };
  }

  it("is opened as a session, asked at once, and moved on by the server with nobody reading", async () => {
    const work: Array<Promise<void>> = [];
    const { api, asked, submits, state, generations } = opening(work);
    const { data } = await api.createGeneration(video);
    expect(JSON.parse(submits[0] ?? "")).toEqual({ app: RAY, operation_ref: data.id, max_duration_s: 900, idle_timeout_s: 60, keepalive_path: "/status" });
    expect(data.state).toBe("running");
    // The engine ends a session nobody has used within ten seconds.
    expect(asked).toContain("POST /v1/sessions/job-1/app/generate");
    expect(asked).not.toContain("POST /v1/jobs");

    // It goes on until the video is kept, closes the session, then stops by itself.
    expect(work).toHaveLength(1);
    state.model = "completed";
    await work[0];
    expect(await generations.get(data.id)).toMatchObject({ state: "succeeded", paid: true, media_id: expect.stringMatching(/^med_/) });
    expect(asked).toContain("POST /v1/sessions/job-1/close");
    // Its charge is read from the job that held it.
    expect((await api.getGeneration(data.id)).data).toMatchObject({ credits_charged: 2, credits_final: true, failure: null });
  });

  it("is a generation that failed, and says why, when the session never opened", async () => {
    const work: Array<Promise<void>> = [];
    const { api, state } = opening(work);
    state.unopened = { state: "failed", attempts: [], failure: { kind: "payment", message: "", reason: "allowance_exhausted" } };
    expect((await api.createGeneration(video)).data).toMatchObject({ state: "failed", credits_charged: 0, failure: { code: "insufficient_credits", message: expect.stringMatching(/Nothing was charged/) } });
    expect(work).toEqual([]);
  });

  it("is refused as busy, with nothing kept, when the engine holds as many sessions as it allows", async () => {
    const { api, state } = opening();
    state.override = (method, path) => (method === "POST" && path === "/v1/sessions" ? { status: 503, body: { code: "no_capacity" }, headers: { "retry-after": "5" } } : null);
    await expect(api.createGeneration(video)).rejects.toMatchObject({ code: "busy" });
    expect((await api.listGenerations()).data).toEqual([]);
  });

  it("is found again when the engine's answer was lost, and never opened twice", async () => {
    const { api, state, jobs, later } = opening();
    state.override = (method, path) => (method === "POST" && path === "/v1/sessions" ? "lost after" : null);
    const { data } = await api.createGeneration(video);
    expect(data.state).toBe("queued");
    state.override = null;
    later();
    expect((await api.getGeneration(data.id)).data?.state).toBe("running");
    expect(jobs.size).toBe(1);
  });

  it("can't be cancelled, since it is paid for as it opens", async () => {
    const { api, asked } = opening();
    const { data } = await api.createGeneration(video);
    await expect(api.cancelGeneration(data.id)).rejects.toMatchObject({ code: "already_started" });
    expect(asked.some((call) => call.endsWith("/cancel"))).toBe(false);
  });

  it("is given back when it made nothing, though the engine says the session delivered", async () => {
    const { api, state, generations, storage } = opening();
    state.model = "failed";
    const { data } = await api.createGeneration(video);
    expect(data).toMatchObject({ state: "failed" });
    state.cost = { status: "observed", fees: { fee_usd: "0.02" }, billable: { fee_usd: "0.02" } };
    const topUp = vi.fn(async () => undefined);
    const media = createMediaStore({ records: memoryUploadRecords(), storage });
    expect(await runGenerationRound({ store: generations, media, engineUrl: "https://engine.example", keyOf: async () => "lpk_adam", reader: "reader", topUp: topUp as never })).toMatchObject({ givenBack: 1 });
    expect(topUp).toHaveBeenCalledWith("usr_real_adam", { amount: "0.02", currency: "USD" }, `giveback-${data.id}`);
  });

  it("is the only kind the server moves on: an ordinary job waits to be read", async () => {
    const made = setup();
    const work: Array<Promise<void>> = [];
    await made.client({ background: (job) => void work.push(job) }).createGeneration(request);
    expect(work).toEqual([]);
  });
});

describe("while an update goes in", () => {
  const RAY = "storyboard/fal-ray-32-t2v";
  const video: GenerationRequest = { kind: "video", app: RAY, prompt: "A praying mantis on a Vespa on Mars", aspect: "16:9", duration_seconds: 5, resolution: "720p" };

  function held(door: "holding" | "closed" = "holding") {
    const made = setup();
    made.state.sessions = [RAY];
    made.state.model = "completed";
    const now = { work: door as "open" | "holding" | "closed" };
    const work: Array<Promise<void>> = [];
    const client = (more: Parameters<typeof made.client>[0] = {}) => made.client({ describeProfile: async (app) => (app === RAY ? knownProfile(app, []) : appProfile(app, made.runners.list)), newWork: async () => now.work, background: (job) => void work.push(job), ...more });
    const media = createMediaStore({ records: memoryUploadRecords(), storage: made.storage });
    const start = (more: Partial<Parameters<typeof startTheLine>[0]> = {}) => startTheLine({ store: made.generations, media, engineUrl: "https://engine.example", keyOf: async () => "lpk_adam", open: async () => now.work === "open", background: (job) => void work.push(job), ...more });
    const askAs = (user: string, prompt = video.prompt) => client({ user: { id: user, name: user } }).createGeneration({ ...video, prompt });
    return { ...made, client, api: client(), now, work, start, askAs };
  }
  const full = (method: string, path: string): Answer | null => (method === "POST" && path === "/v1/sessions" ? { status: 503, body: { code: "no_capacity" } } : null);

  it("takes a new video into the line instead of refusing it, and sends it by itself afterwards", async () => {
    for (const door of ["holding", "closed"] as const) {
      const { api, now, work, start, submits, generations, later } = held(door);
      const { data } = await api.createGeneration(video, "shot-1");
      expect(data).toMatchObject({ state: "queued", failure: null });
      // Asked about, asked for again and followed by the round, it still isn't sent.
      later();
      expect((await api.getGeneration(data.id)).data?.state).toBe("queued");
      expect((await api.createGeneration(video, "shot-1")).data.id).toBe(data.id);
      later(40_000);
      await runGenerationRound({ store: generations, media: createMediaStore({ records: memoryUploadRecords(), storage: memoryStorage() }), engineUrl: "https://engine.example", keyOf: async () => "lpk_adam" });
      expect(await start()).toBe(0);
      expect(submits).toEqual([]);
      expect(await generations.underWay(new Date(0))).toBe(0);

      now.work = "open";
      await start();
      await Promise.all(work);
      expect(submits).toHaveLength(1);
      expect(await generations.get(data.id)).toMatchObject({ state: "succeeded", held_at: null, media_id: expect.stringMatching(/^med_/) });
      expect(await generations.hasLine()).toBe(false);
    }
  });

  it("takes up a video whose server stopped, once nobody has asked about it for a while", async () => {
    const { client, now, work, state, generations, later, storage } = held();
    now.work = "open";
    state.model = "running";
    // Its server goes away: what it was to do in the background is never done.
    const { data } = await client({ background: () => undefined }).createGeneration(video);
    const media = createMediaStore({ records: memoryUploadRecords(), storage });
    const driving = new Set<string>();
    const takeUp = () => driveUnasked({ store: generations, media, engineUrl: "https://engine.example", keyOf: async () => "lpk_adam", background: (job) => void work.push(job), driving });
    later(5000);
    expect(await takeUp()).toBe(0);
    later(10_000);
    expect(await takeUp()).toBe(1);
    later(20_000);
    expect(await takeUp()).toBe(0);
    state.model = "completed";
    await Promise.all(work);
    expect(await generations.get(data.id)).toMatchObject({ state: "succeeded" });
    expect(driving.size).toBe(0);
  });

  it("sends an ordinary job from the line too", async () => {
    const { api, now, start, jobs, generations } = held();
    const { data } = await api.createGeneration(request);
    now.work = "open";
    expect(await start()).toBe(1);
    expect(jobs.size).toBe(1);
    expect(await generations.get(data.id)).toMatchObject({ job_id: "job-1", state: "queued" });
  });

  it("refuses what someone waits for the answer of only once the door is shut", async () => {
    const { api, now, submits } = held("closed");
    await expect(api.runCapability("chat", {})).rejects.toMatchObject({ code: "busy", message: expect.stringMatching(/update is being installed/) });
    now.work = "holding";
    expect((await api.runCapability("chat", {})).source).toBe("live");
    expect(submits).toEqual([]);
  });

  it("answers in Chat with why it can't, once the door is shut", async () => {
    const { api } = held("closed");
    const { id } = (await api.createConversation({ text: "Hello", app: null, aspect: "16:9", duration_seconds: 5 })).data;
    await vi.waitFor(async () => expect(JSON.stringify((await api.getConversation(id)).data?.messages)).toMatch(/An update is being installed/));
  });

  it("can be cancelled in the line, for nothing, and is never sent", async () => {
    const { api, now, start, submits } = held();
    const { data } = await api.createGeneration(video);
    expect((await api.cancelGeneration(data.id)).data).toMatchObject({ state: "failed", credits_charged: 0, failure: { code: "cancelled" } });
    now.work = "open";
    await start();
    expect(submits).toEqual([]);
  });

  it("keeps everyone's place while the engine is full, and passes over someone at their own limit", async () => {
    const { askAs, now, start, state, generations, submits, later } = held();
    const [first, second, other] = [await askAs("usr_a"), (later(), await askAs("usr_a", "A second")), (later(), await askAs("usr_b"))].map(({ data }) => data.id) as [string, string, string];
    now.work = "open";
    state.override = full;
    expect(await start()).toBe(0);
    expect((await Promise.all([first, second, other].map((id) => generations.get(id)))).map((row) => [row?.state, row?.held_at === row?.created_at])).toEqual([["queued", true], ["queued", true], ["queued", true]]);

    state.override = (method, path) => (submits.some((body) => body.includes(other)) ? full(method, path) : null);
    const busyFor = new Set([first, second]);
    vi.stubGlobal("fetch", ((ask) => async (url: URL | string, init?: RequestInit) => (init?.method === "POST" && [...busyFor].some((id) => String(init.body).includes(id)) ? new Response(JSON.stringify({ code: "no_capacity" }), { status: 503 }) : ask(url, init)))(globalThis.fetch));
    await start();
    expect((await generations.get(other))?.job_id).toBe("job-1");
    busyFor.clear();
    state.override = null;
    await start();
    expect(submits.map((body) => (JSON.parse(body) as { operation_ref: string }).operation_ref).slice(-2).sort()).toEqual([first, second].sort());
  });

  it("stops at once when an update begins, and leaves the rest in line", async () => {
    const { askAs, start, generations, submits } = held();
    for (const user of ["usr_a", "usr_b", "usr_c", "usr_d", "usr_e", "usr_f"]) await askAs(user);
    let asked = 0;
    await start({ open: async () => (asked += 1) <= 2 });
    expect(submits).toHaveLength(2);
    expect(await generations.hasLine()).toBe(true);
  });

  it("says why one couldn't be made after all, and charges nothing for it", async () => {
    const { askAs, now, start, state, generations } = held();
    const { id } = (await askAs("usr_a")).data;
    now.work = "open";
    state.override = (method, path) => (method === "POST" && path === "/v1/sessions" ? { status: 402, body: { code: "allowance_exhausted" } } : null);
    await start();
    expect(await generations.get(id)).toMatchObject({ state: "failed", failure_code: "insufficient_credits", paid: false });
    now.work = "holding";
    const gone = (await askAs("usr_b")).data.id;
    now.work = "open";
    await start({ keyOf: async () => null });
    expect(await generations.get(gone)).toMatchObject({ state: "failed", failure_code: "not_available", paid: false });
  });

  it("is found again when the engine's answer was lost, and never opened twice", async () => {
    const { askAs, now, start, state, generations, jobs, work } = held();
    const { id } = (await askAs("usr_a")).data;
    now.work = "open";
    // Hours in line don't make it look like an answer that never came.
    vi.advanceTimersByTime(3 * 3_600_000);
    let lost = true;
    state.override = (method, path) => (method === "POST" && path === "/v1/sessions" && lost ? ((lost = false), "lost after") : null);
    await start();
    vi.advanceTimersByTime(1500);
    await Promise.all(work);
    expect(await generations.get(id)).toMatchObject({ state: "succeeded" });
    expect(jobs.size).toBe(1);
  });
});

describe("a session given a picture", () => {
  const EDIT = "storyboard/fal-kontext-edit";
  const change: GenerationRequest = { ...request, app: EDIT, prompt: "Make it snow" };

  async function given(origin: string | null = "https://studio.example") {
    const made = setup();
    made.state.sessions = [EDIT];
    const bodies: string[] = [];
    const { fetch } = globalThis;
    vi.stubGlobal("fetch", async (url: URL | string, init?: RequestInit) => {
      if (String(url).endsWith("/app/generate")) bodies.push(String(init?.body));
      return fetch(url, init);
    });
    // Its files are read from an address on the instance, signed anew each time.
    made.state.override = (_method, path) => (path === "/made" ? { status: 200, body: "RIFF0000WEBP" } : null);
    let signed = 0;
    const storage = { ...made.storage, signGet: async (key: string, { expiresInSeconds }: { expiresInSeconds: number }) => `/files/${key}?for=${expiresInSeconds}&n=${++signed}` };
    const media = createMediaStore({ records: memoryUploadRecords(), storage });
    const kept = await media.keepMade({ userId: "usr_real_adam", workspaceId: null }, { generationId: "gen_source", bytes: Uint8Array.from(Buffer.from(PNG, "base64")), contentType: "image/png", kind: "image", app: "text-to-image", prompt: "A lighthouse", aspect: "1:1" });
    const api = made.client({ media, describeProfile: async (app) => knownProfile(app, []), origin: async () => origin });
    return { ...made, api, bodies, media, source: kept.id };
  }

  it("signs a picture's address again for one that waited in line, since the first has run out", async () => {
    const { client, bodies, media, generations, source } = await given();
    const api = client({ media, describeProfile: async (app) => knownProfile(app, []), origin: async () => "https://studio.example", newWork: async () => "holding" });
    await api.createGeneration({ ...change, source });
    await api.createGeneration({ ...change, source: "https://pictures.example/a.jpg" });
    const work: Array<Promise<void>> = [];
    vi.advanceTimersByTime(20 * 60_000);
    await startTheLine({ store: generations, media, engineUrl: "https://engine.example", keyOf: async () => "lpk_adam", open: async () => true, background: (job) => void work.push(job) });
    const urls = new Set(bodies.map((body) => (JSON.parse(body) as { image_url: string }).image_url));
    expect([...urls].sort()).toEqual(["https://pictures.example/a.jpg", expect.stringMatching(/^https:\/\/studio\.example\/files\/.+n=2$/)]);
  });

  it("hands its host an address for the picture, the same one each time it asks, and forgets it at the end", async () => {
    const { api, bodies, state, generations, later, source } = await given();
    const { data } = await api.createGeneration({ ...change, source });
    expect(data).toMatchObject({ state: "running", inputs: [{ role: "source", media_id: source }] });
    later();
    await api.getGeneration(data.id);
    const [first, ...rest] = bodies;
    expect(JSON.parse(first ?? "")).toMatchObject({ prompt: "Make it snow", image_url: expect.stringMatching(/^https:\/\/studio\.example\/files\/.+for=960/) });
    expect(rest.length).toBeGreaterThan(0);
    expect(rest.every((body) => body === first)).toBe(true);
    state.model = "completed";
    later();
    expect((await api.getGeneration(data.id)).data?.state).toBe("succeeded");
    expect(await generations.get(data.id)).toMatchObject({ handed: null, inputs: [{ media_id: source }] });
  });

  it("reads a picture named by its address on this instance, and hands a link on as it is", async () => {
    const { api, bodies, source } = await given();
    await api.createGeneration({ ...change, source: `/api/media/${source}` });
    // A character this instance comes with has its portrait at a path of its own.
    await api.createGeneration({ ...change, source: "/characters/mara.webp" });
    await api.createGeneration({ ...change, source: "https://pictures.example/a.jpg" });
    expect(JSON.parse(bodies[0] ?? "").image_url).toMatch(/^https:\/\/studio\.example\/files\//);
    expect(JSON.parse(bodies[1] ?? "").image_url).toBe("https://studio.example/characters/mara.webp");
    expect(JSON.parse(bodies.at(-1) ?? "").image_url).toBe("https://pictures.example/a.jpg");
  });

  it("starts nothing when a model couldn't read the picture", async () => {
    for (const origin of [null, "http://localhost:3100"]) {
      const { api, submits, source } = await given(origin);
      await expect(api.createGeneration({ ...change, source })).rejects.toThrow(/can’t be reached from the internet/);
      expect(submits).toEqual([]);
    }
    const { api, submits } = await given();
    for (const source of ["/api/media/med_gone", "http://10.0.0.5/a.jpg"]) await expect(api.createGeneration({ ...change, source })).rejects.toThrow(/Choose one from your library/);
    await expect(api.createGeneration(change)).rejects.toMatchObject({ code: "input_required" });
    expect(submits).toEqual([]);
  });
});

describe("what the agent makes with a session model", () => {
  const FLUX = "storyboard/fal-flux-schnell";
  const GROK = "storyboard/fal-grok-imagine-lite-t2v";
  const ask = (text: string) => ({ text, app: null, aspect: "9:16" as const, duration_seconds: 6 });
  /** An instance whose only runners for pictures and video are session models. */
  function sessions() {
    const made = setup();
    made.state.sessions = [FLUX, GROK];
    const api = made.client({ describeProfile: async (app) => knownProfile(app, app === "text-to-image" ? [{ metadata: null }] : []) });
    const said = (id: string, index = 1) =>
      vi.waitFor(async () => {
        const message = (await api.getConversation(id)).data?.messages[index];
        if (message?.role !== "agent" || message.state !== "done") throw new Error("still deciding");
        return message;
      });
    return { ...made, api, said };
  }

  it("makes a picture with one when the capability's own runners can't be asked", async () => {
    const { api, state, submits, said } = sessions();
    state.says = "image\nA lighthouse at dusk";
    const message = await said((await api.createConversation(ask("a picture of a lighthouse"))).data.id);
    expect(message.text).toMatch(/^I've started the picture, for 2 credits\./);
    expect(JSON.parse(submits[0] ?? "")).toMatchObject({ app: FLUX, max_duration_s: 900 });
    expect(message.generation_ids).toHaveLength(1);
  });

  it("tries the session model first for a picture, which costs less than the capability's own runners", async () => {
    const made = setup();
    made.state.sessions = [FLUX];
    const api = made.client({ describeProfile: async (app) => knownProfile(app, made.runners.list) });
    made.state.says = "image\nA lighthouse at dusk";
    const { id } = (await api.createConversation(ask("a picture of a lighthouse"))).data;
    await vi.waitFor(() => expect(made.submits).toHaveLength(1));
    expect(JSON.parse(made.submits[0] ?? "")).toMatchObject({ app: FLUX });
    expect(id).toBeTruthy();
  });

  it("sends a model sold by size as the cheapest size that covers the request, at that size's price", async () => {
    const { api, state, submits } = sessions();
    state.sessions = [`${GROK}--720p5s`, `${GROK}--720p11s`, `${FLUX}--8mp`];
    state.prices = { [`${GROK}--720p5s`]: "0.15", [`${GROK}--720p11s`]: "0.33", [`${FLUX}--8mp`]: "0.024" };
    const clip = { kind: "video" as const, app: GROK, prompt: "A lighthouse", aspect: "16:9" as const, duration_seconds: 5, resolution: "720p" as const };
    expect((await api.listOfferings()).data.map((entry) => entry.app)).toEqual(expect.arrayContaining([GROK, FLUX]));
    expect((await api.quoteGeneration(clip)).data.credits).toBe(15);
    expect((await api.quoteGeneration({ ...clip, duration_seconds: 8 })).data.credits).toBe(33);

    const made = (await api.createGeneration(clip)).data;
    expect(made).toMatchObject({ credits_charged: 15, request: { app: GROK } });
    expect(JSON.parse(submits[0] ?? "")).toMatchObject({ app: `${GROK}--720p5s` });

    await expect(api.createGeneration({ ...clip, resolution: "1080p" })).rejects.toThrow(/at that length and resolution/);
    expect(submits).toHaveLength(1);
  });

  it("prices a video and waits for a yes before starting it", async () => {
    const { api, state, submits, asked: calls, said } = sessions();
    const thoughts = () => calls.filter((call) => call === "POST /v1/jobs").length;
    state.says = "video\nA lighthouse at dusk, slow push in";
    const { id } = (await api.createConversation(ask("a video of a lighthouse"))).data;
    const asked = await said(id);
    expect(asked).toMatchObject({ generation_ids: [], text: "A 6-second video costs 2 credits. Shall I make it?" });
    expect(submits).toEqual([]);

    expect(thoughts()).toBe(1);
    await api.sendMessage(id, ask("Yes, go ahead"));
    const started = await said(id, 3);
    expect(started.text).toMatch(/^I've started the video, for 2 credits\./);
    expect(started.generation_ids).toHaveLength(1);
    expect(submits).toHaveLength(1);
    expect(JSON.parse(submits[0] ?? "")).toMatchObject({ app: GROK, max_duration_s: 900 });
    // Nothing to play until it is made and kept.
    expect((await api.getGeneration(started.generation_ids[0] ?? "")).data).toMatchObject({ video: null, image: null, request: { kind: "video", app: GROK, prompt: "A lighthouse at dusk, slow push in", aspect: "9:16", duration_seconds: 6 } });
    // The yes started it: the model wasn't asked what a yes means.
    expect(thoughts()).toBe(1);
  });

  it("starts nothing when the answer isn't a yes, and doesn't keep the video waiting", async () => {
    const { api, state, submits, said } = sessions();
    state.says = "video\nA lighthouse at dusk";
    const { id } = (await api.createConversation(ask("a video of a lighthouse"))).data;
    await said(id);
    state.says = "reply\nNo problem, I've left it.";
    await api.sendMessage(id, ask("No, too much"));
    expect(await said(id, 3)).toMatchObject({ generation_ids: [], text: "No problem, I've left it." });
    await api.sendMessage(id, ask("yes"));
    await said(id, 5);
    expect(submits).toEqual([]);
  });

  it("starts a video at once for someone who has asked not to be asked", async () => {
    const { api, state, submits, said } = sessions();
    await api.updatePreferences({ confirmBeforeSpending: false });
    state.says = "video\nA lighthouse at dusk";
    const message = await said((await api.createConversation(ask("a video of a lighthouse"))).data.id);
    expect(message.text).toMatch(/^I've started the video, for 2 credits\./);
    expect(submits).toHaveLength(1);
  });

  it("follows what the instance keeps for the person, and asks first when that can't be read", async () => {
    const made = setup();
    made.state.sessions = [FLUX, GROK];
    const describeProfile = async (app: string) => knownProfile(app, []);
    const said = (api: ReturnType<typeof made.client>, id: string) =>
      vi.waitFor(async () => {
        const message = (await api.getConversation(id)).data?.messages[1];
        if (message?.role !== "agent" || message.state !== "done") throw new Error("still deciding");
        return message;
      });
    made.state.says = "video\nA lighthouse at dusk";
    const store = memoryPreferenceStore();
    const kept = made.client({ describeProfile, preferences: createPreferences({ store }) });
    await kept.updatePreferences({ confirmBeforeSpending: false });
    expect((await said(kept, (await kept.createConversation(ask("a video of a lighthouse"))).data.id)).text).toMatch(/^I've started the video/);
    expect(made.submits).toHaveLength(1);
    // The database can't be asked: nothing is spent without a yes.
    const unreadable = made.client({ describeProfile, preferences: createPreferences({ store: { ...store, read: () => Promise.reject(new Error("unreachable")) } }) });
    expect((await said(unreadable, (await unreadable.createConversation(ask("a video of a lighthouse"))).data.id)).generation_ids).toEqual([]);
    expect(made.submits).toHaveLength(1);
  });

  it("says so and asks nothing when the balance doesn't cover the video", async () => {
    const { api, state, submits, said } = sessions();
    state.says = "video\nA lighthouse at dusk";
    state.available = "0.01";
    const { id } = (await api.createConversation(ask("a video of a lighthouse"))).data;
    expect((await said(id)).text).toMatch(/costs 2 credits and the balance doesn't cover it/);
    await api.sendMessage(id, ask("yes"));
    await said(id, 3);
    expect(submits).toEqual([]);
  });

  describe("from a picture", () => {
    const I2V = "storyboard/fal-grok-imagine-lite-i2v";
    const HOLD = "Bring this picture to life.";
    /** An instance that animates pictures, with one of the person's own in their library. */
    async function pictures(sold: string[] = [FLUX, GROK, I2V]) {
      const made = setup();
      made.state.sessions = sold;
      const prompts: string[] = [];
      const handed: string[] = [];
      const answer = globalThis.fetch;
      vi.stubGlobal("fetch", vi.fn(async (url: URL | string, init?: RequestInit) => {
        const path = new URL(String(url)).pathname;
        if (path === "/v1/jobs" && init?.method === "POST") prompts.push(String(init.body));
        if (path.endsWith("/app/generate")) handed.push(String(init?.body));
        return answer(url, init);
      }));
      made.state.override = (_method, path) => (path === "/made" ? { status: 200, body: "RIFF0000WEBP" } : null);
      const storage = { ...made.storage, signGet: async (key: string) => `/files/${key}` };
      const media = createMediaStore({ records: memoryUploadRecords(), storage });
      const api = made.client({ media, preferences: createPreferences({ store: memoryPreferenceStore() }), describeProfile: async (app) => knownProfile(app, []), origin: async () => "https://studio.example" });
      const { data: ticket } = await api.requestUpload({ kind: "image", name: "creature.png", content_type: "image/png", size_bytes: 3, aspect: "1:1" });
      made.storage.put(ticket.url, new Uint8Array([1, 2, 3]), "image/png");
      const creature = (await api.completeUpload(ticket.id)).data;
      if (!creature) throw new Error("expected the upload to land");
      const said = (id: string, index = 1) =>
        vi.waitFor(async () => {
          const message = (await api.getConversation(id)).data?.messages[index];
          if (message?.role !== "agent" || message.state !== "done") throw new Error("still deciding");
          return message;
        });
      return { ...made, api, said, creature, prompts, handed };
    }

    it("starts a video from what was attached, in its shape, once its price has a yes", async () => {
      const { api, state, submits, said, creature, prompts, handed } = await pictures();
      // A model may say video for it: with a picture attached, that is a video of the picture.
      state.says = "video\nThe creature dances, bouncing from foot to foot";
      const created = (await api.createConversation({ ...ask("Can you make a video of the Livepeer logo creature dancing?"), attachment_ids: [creature.id] })).data;
      expect(created.messages[0]).toMatchObject({ attachments: [{ id: creature.id, kind: "image", title: "creature", image: creature.image }] });
      expect((await said(created.id)).text).toBe("A 6-second video that starts from “creature” costs 2 credits. Shall I make it?");
      expect(prompts[0]).toContain("[Attached a picture: “creature”]");
      expect(prompts[0]).toContain("animate: they want");
      expect(submits).toEqual([]);

      await api.sendMessage(created.id, ask("yes"));
      const started = await said(created.id, 3);
      expect(started.generation_ids).toHaveLength(1);
      expect(JSON.parse(submits[0] ?? "")).toMatchObject({ app: I2V });
      expect((await api.getGeneration(started.generation_ids[0] ?? "")).data?.request).toMatchObject({ app: I2V, first_frame: creature.id, aspect: "1:1", prompt: "The creature dances, bouncing from foot to foot" });
      expect(JSON.parse(handed[0] ?? "").image_url).toMatch(/^https:\/\/studio\.example\//);
    });

    it("still has the picture later in the conversation, and after the instance forgot it", async () => {
      const { api, state, said, creature, prompts } = await pictures();
      state.says = "reply\nYes, I can animate it.";
      const { id } = (await api.createConversation({ ...ask("Can you use this?"), attachment_ids: [creature.id] })).data;
      await said(id);
      state.says = "animate\nIt dances";
      await api.sendMessage(id, ask("Then make it dance"));
      expect((await said(id, 3)).text).toMatch(/^A 6-second video that starts from “creature” costs/);

      const history = [{ id: "msg_a", role: "user" as const, text: "Can you use this?", attachment_ids: [creature.id, "med_someone_elses"], created_at: "2026-11-28T10:00:00Z" }];
      const resumed = (await api.sendMessage("cnv_forgotten", { ...ask("Then make it dance"), history })).data;
      expect(resumed?.messages[0]).toMatchObject({ attachments: [{ id: creature.id }] });
      expect((await said("cnv_forgotten", 2)).text).toMatch(/starts from “creature”/);
      expect(prompts.at(-1)).toContain("There is a picture in this conversation");
    });

    it("animates a picture made in the conversation, once it is there", async () => {
      const { api, state, said, submits, generations } = await pictures();
      state.says = "image\nA lighthouse at dusk";
      const { id } = (await api.createConversation(ask("a picture of a lighthouse"))).data;
      const [made = ""] = (await said(id)).generation_ids;
      state.says = "animate\nWaves roll in";
      await api.sendMessage(id, ask("Animate it"));
      expect((await said(id, 3)).text).toMatch(/still being made/);
      expect(submits).toHaveLength(1);
      state.model = "completed";
      await vi.waitFor(async () => {
        vi.advanceTimersByTime(3000);
        expect((await api.getGeneration(made)).data?.state).toBe("succeeded");
      });
      await api.sendMessage(id, ask("Animate it"));
      expect((await said(id, 5)).text).toMatch(/^A 6-second video that starts from “A lighthouse/);
      expect((await generations.get(made))?.media_id).toBeTruthy();
    });

    it("needs no language model for a picture sent with no words", async () => {
      const { api, said, creature, prompts } = await pictures();
      const { id } = (await api.createConversation({ ...ask(HOLD), attachment_ids: [creature.id] })).data;
      expect((await said(id)).text).toMatch(/starts from “creature”/);
      expect(prompts).toEqual([]);
    });

    it("answers a question about one, and never swaps it for a picture made from words", async () => {
      const { api, state, said, creature, submits } = await pictures();
      state.says = "reply\nI can't see it, but I can animate it.";
      const { id } = (await api.createConversation({ ...ask("What do you think?"), attachment_ids: [creature.id] })).data;
      expect(await said(id)).toMatchObject({ generation_ids: [], text: "I can't see it, but I can animate it." });
      state.says = "image\nA creature in blue";
      await api.sendMessage(id, { ...ask("Make it blue"), attachment_ids: [creature.id] });
      expect((await said(id, 3)).text).toMatch(/^I can't change a picture in Chat yet/);
      expect(submits).toEqual([]);
    });

    it("says so in plain words where nothing can start from one, and makes nothing", async () => {
      const { api, state, said, creature, submits } = await pictures([FLUX, GROK, "storyboard/fal-pixverse-transition"]);
      state.says = "video\nIt dances";
      const { id } = (await api.createConversation({ ...ask("Make it dance"), attachment_ids: [creature.id] })).data;
      expect(await said(id)).toMatchObject({ generation_ids: [], text: "I can't start a video from a picture here right now, so I haven't made anything. I can make one from a description instead." });
      expect(submits).toEqual([]);
    });

    it("says the picture is gone when it was deleted before the yes", async () => {
      const { api, state, said, creature, submits } = await pictures();
      state.says = "animate\nIt dances";
      const { id } = (await api.createConversation({ ...ask("Make it dance"), attachment_ids: [creature.id] })).data;
      await said(id);
      await api.deleteMedia(creature.id);
      await api.sendMessage(id, ask("yes"));
      expect((await said(id, 3)).text).toMatch(/isn't in your library/);
      expect(submits).toEqual([]);
    });
  });

  it("makes one shot at a time: a piece of several shots is refused in words, never made up", async () => {
    const { api, state, submits, said } = sessions();
    state.says = "film\nA trailer about a lighthouse keeper";
    const message = await said((await api.createConversation(ask("a trailer about a lighthouse keeper"))).data.id);
    expect(message).toMatchObject({ generation_ids: [], text: expect.stringMatching(/several shots isn't offered here yet/) });
    expect(submits).toEqual([]);
  });
});

describe("the same reference, sent again", () => {
  it("answers with the generation it started, and starts and charges for nothing more", async () => {
    const { api, jobs, submits, state, later, finish } = setup();
    const first = (await api.createGeneration(request, "shot-1")).data;
    expect((await api.createGeneration({ ...request }, "shot-1")).data.id).toBe(first.id);
    later();
    finish("job-1", succeeded);
    // Answered with even once the balance is spent, and as it is now.
    state.available = "0.00";
    expect((await api.createGeneration(request, "shot-1")).data).toMatchObject({ id: first.id, state: "succeeded" });
    expect(jobs.size).toBe(1);
    expect(submits).toHaveLength(1);
  });

  it("starts one when several arrive at once", async () => {
    const { api, jobs, submits } = setup();
    const made = await Promise.all(Array.from({ length: 6 }, () => api.createGeneration(request, "shot-1")));
    expect(new Set(made.map(({ data }) => data.id)).size).toBe(1);
    expect(jobs.size).toBe(1);
    expect(submits).toHaveLength(1);
  });

  it("finds the job when the first answer was lost on its way from the engine", async () => {
    const { api, jobs, state, later } = setup();
    state.override = (method, path) => (method === "POST" && path === "/v1/jobs" ? "lost after" : null);
    const first = (await api.createGeneration(request, "shot-1")).data;
    state.override = null;
    later();
    expect((await api.createGeneration(request, "shot-1")).data).toMatchObject({ id: first.id, state: "queued" });
    expect(jobs.size).toBe(1);
  });

  it("is refused for a different request, with nothing started", async () => {
    const { api, jobs } = setup();
    await api.createGeneration(request, "shot-1");
    await expect(api.createGeneration({ ...request, prompt: "A harbour" }, "shot-1")).rejects.toMatchObject({ name: "GenerationRefused", code: "operation_ref_conflict" });
    const both = await Promise.allSettled([api.createGeneration(request, "shot-2"), api.createGeneration({ ...request, prompt: "A harbour" }, "shot-2")]);
    expect(both.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(jobs.size).toBe(2);
  });

  it("belongs to one account, and calls without one each start another", async () => {
    const { api, client, jobs } = setup();
    const mine = (await api.createGeneration(request, "shot-1")).data;
    const theirs = (await client({ user: { id: "usr_rae", name: "Rae" } }).createGeneration(request, "shot-1")).data;
    expect(theirs.id).not.toBe(mine.id);
    await api.createGeneration(request);
    await api.createGeneration(request);
    expect(jobs.size).toBe(4);
  });

  it("can be used again after a refusal, since nothing was started", async () => {
    const { api, jobs, state } = setup();
    state.available = "0.00";
    await expect(api.createGeneration(request, "shot-1")).rejects.toMatchObject({ code: "insufficient_credits" });
    state.available = "1.00";
    state.override = (method, path) => (method === "POST" && path === "/v1/jobs" ? { status: 503, body: { error: "full" }, headers: { "retry-after": "5" } } : null);
    await expect(api.createGeneration(request, "shot-1")).rejects.toMatchObject({ code: "busy" });
    state.override = null;
    expect((await api.createGeneration(request, "shot-1")).data.state).toBe("queued");
    expect(jobs.size).toBe(1);
  });

  it("is refused once what it made has been deleted, and copies and gives back nothing", async () => {
    const { api, generations, jobs, later, finish, storage } = setup();
    const { id } = (await api.createGeneration(request, "shot-1")).data;
    later();
    finish("job-1", succeeded);
    const done = (await api.getGeneration(id)).data;
    await api.deleteMedia(done?.media_id ?? "");
    await expect(api.createGeneration(request, "shot-1")).rejects.toMatchObject({ code: "operation_ref_conflict" });
    await expect(api.createGeneration({ ...request, prompt: "A harbour" }, "shot-1")).rejects.toMatchObject({ code: "operation_ref_conflict" });
    expect(await generations.get(id)).toBeNull();
    expect(storage.keys()).toEqual([]);
    expect(jobs.size).toBe(1);
  });
});
