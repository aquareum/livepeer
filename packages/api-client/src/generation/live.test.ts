import { memoryStorage } from "@livepeer/storage/memory";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApiClient, createMediaStore, memoryGenerations, memoryUploadRecords, type GenerationRequest } from "../index";
import type { AsyncJob } from "../live/engine";
import { appProfile } from "./profiles";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7]).toString("base64");
const ENVELOPE = JSON.stringify({ model: { name: "flux" }, endpoints: { images: { profile: "openai.images.v1" } } });
const request: GenerationRequest = { kind: "image", app: "text-to-image", prompt: "A lighthouse at dusk, low sun behind it", aspect: "1:1", duration_seconds: null, resolution: null };

type Job = AsyncJob & { ref: string; body: string };
type Answer = { status: number; body?: unknown; headers?: Record<string, string> };

/** An engine that queues jobs, as its contract says: idempotent by reference, and cancelled only while queued. */
function engine() {
  const jobs = new Map<string, Job>();
  const asked: string[] = [];
  const state = { available: "1.00", status: "active", cost: { status: "observed", fees: { fee_usd: "0.0199" } } as unknown, unit: "fixed", result: JSON.stringify({ created: 1, data: [{ b64_json: PNG }] }), override: null as ((method: string, path: string) => Answer | "lost" | "lost after" | null) | null };
  const submits: string[] = [];
  const handle = (method: string, path: string, body: string, auth: string | null): Answer => {
    if (path === "/v1/offerings") return { status: 200, body: [{ app: "text-to-image", modes: ["single-shot"], rate_low: null, rate_high: { amount: "1", currency: "wei", unit: state.unit, price_usd: "0.02", source: "orchestrator", observed_at: "", observed_by: "" }, rate_status: "available", stale: false, runner_count: 1, ready_count: 1, observed_at: "" }] };
    if (auth !== "Bearer lpk_adam") return { status: 401, body: { error: "no" } };
    if (path === "/v1/allowance") return { status: 200, body: { allocation_id: "a", status: state.status, granted: { amount: "5", currency: "USD" }, spent: { amount: "4", currency: "USD" }, available: { amount: state.available, currency: "USD" } } };
    if (path === "/v1/jobs" && method === "POST") {
      submits.push(body);
      const ref = (JSON.parse(body) as { operation_ref: string }).operation_ref;
      const known = [...jobs.values()].find((job) => job.ref === ref);
      if (known) return known.body === body ? { status: 200, body: known } : { status: 409, body: { error: "conflict", code: "operation_conflict" } };
      const job: Job = { id: `job-${jobs.size + 1}`, ref, body, state: "queued", attempts: [], failure: null, result: null, created_at: "", started_at: null, completed_at: null };
      jobs.set(job.id, job);
      return { status: 202, body: job };
    }
    const job = jobs.get(path.split("/")[3] ?? "");
    if (!job) return { status: 404, body: { error: "no job" } };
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

  it("says what an unconfirmed job took, to the nearest credit, once the engine has settled it", async () => {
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
