import { afterEach, describe, expect, it, vi } from "vitest";

import { EngineError, OPERATOR_DATA_SOURCES, createMockProvider, createOperatorClient, memoryGenerations, operatorCan, type EngineJob, type EngineJobCost, type GenerationRecord, type JobOutcome } from "../index";
import { costClasses, giveBack, ranMs, resultHold, waitedMs, wasCancelled, whatHappened } from "./jobs";

afterEach(() => vi.unstubAllGlobals());

const NOW = Date.parse("2026-12-01T12:00:00Z");
const at = (minutes: number): string => new Date(NOW + minutes * 60_000).toISOString();
const fees = (usd: string | null, rows = 1) => ({ fee_eth: "0.00001", fee_usd: usd, row_count: rows });
const job = (extra: Partial<EngineJob> = {}): EngineJob => ({ id: "job_1", actor_id: "usr_adam", tenant_id: "t", operation_ref: "gen_1", mode: "async", app: "text-to-image", capability: null, model: null, state: "succeeded", category: null, recovery: null, attempts: [], failure: null, result: { storage: "stored", expires_at: at(60) }, created_at: at(-10), started_at: at(-8), completed_at: at(-7), ...extra });
const outcome = (extra: Partial<JobOutcome> = {}): JobOutcome => ({ job_id: "job_1", state: "failed", failure_code: "failed", ended_at: at(-1), settle_at: null, given_back_at: null, ...extra });
const cost = (extra: Partial<EngineJobCost> = {}): EngineJobCost => ({ status: "observed", fees: fees("0.02"), billable: fees("0", 0), attempts: [{ attempt_number: 1, cost_class: "failed_after_payment", fees: fees("0.02") }], ...extra });

describe("what a job's row says", () => {
  it("counts the wait apart from the run, for an async job only", () => {
    expect([waitedMs(job(), NOW), ranMs(job())]).toEqual([120_000, 60_000]);
    expect(waitedMs(job({ state: "queued", started_at: null, completed_at: null, result: null }), NOW)).toBe(600_000);
    const immediate = job({ mode: "immediate", started_at: null, created_at: at(-2), completed_at: at(-1) });
    expect([waitedMs(immediate, NOW), ranMs(immediate)]).toEqual([null, 60_000]);
  });

  it("gives a job that was cancelled a wait and no run, and doesn't call it a failure", () => {
    const cancelled = job({ state: "failed", started_at: null, result: null, failure: { kind: "abandoned", message: "cancelled before it ran", status_code: null, body: null, payment_sent: false, reason: "cancelled" } });
    expect([waitedMs(cancelled, NOW), ranMs(cancelled), wasCancelled(cancelled)]).toEqual([180_000, null, true]);
    expect(wasCancelled(job({ state: "failed" }))).toBe(false);
  });

  it("says whether the answer is still held", () => {
    expect(resultHold(job(), NOW)).toBe("held");
    expect(resultHold(job({ result: { storage: "stored", expires_at: null } }), NOW)).toBe("held");
    expect(resultHold(job({ result: { storage: "stored", expires_at: at(-1) } }), NOW)).toBe("dropped");
    expect(resultHold(job({ result: { storage: "inline", expires_at: null } }), NOW)).toBe("not_kept");
    expect(resultHold(job({ state: "failed" }), NOW)).toBe("not_kept");
    expect(resultHold(job({ result: null }), NOW)).toBeNull();
  });

  it("names each cost class once", () => {
    const attempts = (["failed_after_payment", "failed_after_payment", "delivered"] as const).map((cost_class, index) => ({ attempt_number: index + 1, cost_class, fees: fees("0.02") }));
    expect(costClasses(cost({ attempts }))).toEqual(["failed_after_payment", "delivered"]);
  });

  it("says whether a fee was given back, is due, is the operator's to decide, or wasn't", () => {
    expect(giveBack(outcome({ given_back_at: at(0) }), cost())).toBe("given");
    expect(giveBack(outcome({ settle_at: at(2) }), cost({ status: "pending" }))).toBe("due");
    expect(giveBack(outcome({ failure_code: "outcome_unknown" }), cost())).toBe("operator");
    expect(giveBack(outcome(), cost())).toBe("not");
    // Nothing was lost, the job isn't this instance's, or it didn't fail.
    expect(giveBack(outcome({ failure_code: "cancelled" }), cost({ status: "none", fees: fees("0", 0), attempts: [] }))).toBeNull();
    expect(giveBack(outcome({ failure_code: "outcome_unknown" }), cost({ status: "none", fees: fees("0", 0), attempts: [] }))).toBeNull();
    expect(giveBack(null, cost())).toBeNull();
    expect(giveBack(outcome({ state: "succeeded", failure_code: null }), cost())).toBeNull();
  });
});

describe("the operator's job functions on the engine", () => {
  const engine = { url: "http://engine.test", reader: "reader-token", admin: "admin-token" };
  type Answer = { status?: number; body: unknown };
  /** An engine that answers by path, keeping what it was asked and with which token. */
  const serve = (routes: Record<string, Answer>) => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: URL, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${url.pathname}${url.search}`;
      asked.push(`${key} ${(init?.headers as Record<string, string>).Authorization ?? "no token"}`);
      const answer = routes[key] ?? { status: 404, body: { code: "not_found" } };
      return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200 });
    });
    return asked;
  };
  const client = (extra: Partial<Parameters<typeof createOperatorClient>[0]> = {}) => createOperatorClient({ engine, provider: createMockProvider(), env: {}, pricing: { creditsPerUsd: 100, default: 1.3 }, ...extra });
  const engineJob = (extra: object = {}) => ({ ...job(), result: { storage: "stored", content_type: "image/png", size_bytes: 3_000_000, sha256: "ab", location: "/v1/jobs/job_1/result", expires_at: at(60) }, ...extra });

  it("leaves out what an answer was and where it is, keeping only whether it is held", async () => {
    serve({ "GET /v1/jobs?limit=50": { body: [engineJob(), engineJob({ id: "job_2", result: null })] } });
    const { data } = await client().listJobs();
    expect(data.map((entry) => entry.result)).toEqual([{ storage: "stored", expires_at: at(60) }, null]);
    expect(JSON.stringify(data)).not.toMatch(/location|sha256|size_bytes|image\/png/);
  });

  it("cancels with the admin token", async () => {
    const asked = serve({ "POST /v1/jobs/job_1/cancel": { body: engineJob({ state: "failed", result: null }) } });
    expect(await client().cancelJob("job_1")).toMatchObject({ source: "live", data: { cancelled: true, job: { id: "job_1", state: "failed" } } });
    expect(asked).toEqual(["POST /v1/jobs/job_1/cancel Bearer admin-token"]);
  });

  it("hands back one that had stopped waiting, read with the reader token", async () => {
    const asked = serve({ "POST /v1/jobs/job_1/cancel": { status: 409, body: { code: "job_not_queued" } }, "GET /v1/jobs/job_1": { body: engineJob({ state: "running", result: null }) } });
    expect((await client().cancelJob("job_1")).data).toMatchObject({ cancelled: false, job: { state: "running" } });
    expect(asked[1]).toBe("GET /v1/jobs/job_1 Bearer reader-token");
  });

  it("passes on any other refusal, and one with no admin token at all", async () => {
    serve({ "POST /v1/jobs/job_1/cancel": { status: 403, body: {} } });
    await expect(client().cancelJob("job_1")).rejects.toBeInstanceOf(EngineError);
    const asked = serve({ "POST /v1/jobs/job_1/cancel": { status: 401, body: {} } });
    await expect(client({ engine: { url: engine.url, reader: engine.reader } }).cancelJob("job_1")).rejects.toMatchObject({ status: 401 });
    expect(asked).toEqual(["POST /v1/jobs/job_1/cancel no token"]);
  });

  it("reads what a job cost with the reader token, and what became of it from the instance, which tells it nothing of what was asked for", async () => {
    const asked = serve({ "GET /v1/jobs/job_1/cost": { body: cost() } });
    const generations = memoryGenerations();
    const record = { id: "gen_1", user_id: "usr_adam", workspace_id: null, app: "text-to-image", job_id: "job_1", submission: { payload: { prompt: "A lighthouse" } }, profile: "openai.images.v1", request: { prompt: "A lighthouse" }, inputs: [], state: "failed", failure_code: "failed", paid: true, media_id: "med_1", result_expires_at: null, checked_at: null, collecting_until: null, created_at: at(-9), started_at: at(-8), ended_at: at(-7), settle_at: null, given_back_at: at(-5) } as unknown as GenerationRecord;
    await generations.insert(record, 4);
    const { data } = await client({ generations }).getJobDetail("job_1");
    expect(data).toEqual({ cost: cost(), outcome: { job_id: "job_1", state: "failed", failure_code: "failed", ended_at: at(-7), settle_at: null, given_back_at: at(-5) } });
    expect(JSON.stringify(data)).not.toMatch(/lighthouse|med_1|usr_adam/);
    expect(asked).toEqual(["GET /v1/jobs/job_1/cost Bearer reader-token"]);
  });

  it("still says what became of a job whose cost can't be read", async () => {
    serve({});
    expect((await client({ generations: memoryGenerations() }).getJobDetail("job_9")).data).toEqual({ cost: null, outcome: null });
  });

  it("reads what each job in a list cost, and says so of one it couldn't read", async () => {
    const asked = serve({ "GET /v1/jobs/job_1/cost": { body: cost() } });
    const { data, source } = await client().listJobCosts(["job_1", "job_9"]);
    expect([data, source]).toEqual([{ job_1: cost(), job_9: null }, "live"]);
    expect(asked).toHaveLength(2);
    expect(asked.every((line) => line.endsWith("Bearer reader-token"))).toBe(true);
  });

  it("reads each account's costs over the same days, and says so of one it couldn't read", async () => {
    const summary = { start: "", end: "", by_class: {}, jobs_with_cost: 1, jobs_pending: 0, by_app: { "livepeer/chat": { delivered: fees("0.02") } } };
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL, init?: RequestInit) => {
      const { pathname, searchParams } = new URL(String(url));
      asked.push([pathname, searchParams.get("actor_id"), new Headers(init?.headers).get("authorization")].join(" "));
      return searchParams.get("actor_id") === "usr_1" ? Response.json(summary) : Response.json({ error: { code: "internal" } }, { status: 500 });
    }));
    const { data, source } = await client().getAccountCosts(["usr_1", "usr_2"], 30);
    expect([data, source]).toEqual([{ usr_1: summary, usr_2: null }, "live"]);
    expect(asked).toContain("/v1/costs/summary usr_1 Bearer reader-token");
    expect(asked.every((line) => line.endsWith("Bearer reader-token"))).toBe(true);
  });

  it("lists every uncertain job the engine still lists, each with its fee", async () => {
    const asked = serve({
      "GET /v1/jobs?limit=500": { body: [engineJob(), engineJob({ id: "job_2", state: "uncertain", result: null }), engineJob({ id: "job_3", state: "uncertain", result: null }), engineJob({ id: "job_4", state: "failed", result: null })] },
      "GET /v1/jobs/job_2/cost": { body: cost({ fees: fees("0.0200207") }) },
    });
    const { data } = await client().listUncertainJobs();
    expect(data.map((entry) => [entry.job.id, entry.cost?.fees.fee_usd ?? null])).toEqual([["job_2", "0.0200207"], ["job_3", null]]);
    expect(asked.every((line) => line.endsWith("Bearer reader-token"))).toBe(true);
  });

  it("counts what is waiting to be collected, lost and stored, from the instance alone", async () => {
    const asked = serve({});
    const generations = { outcomeOf: async () => null, tally: vi.fn(async () => ({ to_collect: 2, collect_by: at(90), lost: 1 })), underWay: async () => 0 };
    const { data } = await client({ generations, media: { stored: async () => ({ files: 3, bytes: 900 }) } }).getGenerationTally();
    expect(data).toEqual({ to_collect: 2, collect_by: at(90), lost: 1, stored_files: 3, stored_bytes: 900 });
    expect(asked).toEqual([]);
  });

  it("counts what a restart would end: sessions, and jobs running for no longer than one can", async () => {
    const running = (id: string, minutes: number) => engineJob({ id, state: "running", created_at: new Date(Date.now() - minutes * 60_000).toISOString() });
    const asked = serve({
      "GET /v1/jobs?limit=500": { body: [running("video", 3), { ...running("answer", 1), mode: "immediate" }, { ...running("picture", 1), mode: "async" }, running("lost", 600), { ...running("lost video", 40), mode: "session" }, engineJob()] },
      "GET /v1/sessions?limit=500": { body: [{ id: "video", state: "open" }, { id: "other", state: "opening" }, { id: "past", state: "closed" }] },
    });
    expect((await client().countUnderWay()).data).toEqual({ all: 5, sessions: 2, runs: 1 });
    expect(asked.every((line) => line.endsWith("Bearer reader-token"))).toBe(true);
  });

  it("counts from what the instance started when the engine doesn't answer", async () => {
    serve({});
    const generations = { outcomeOf: async () => null, tally: async () => ({ to_collect: 0, collect_by: null, lost: 0 }), underWay: vi.fn(async (_since: Date) => 2) };
    expect((await client({ generations }).countUnderWay()).data).toEqual({ all: 2, sessions: 2, runs: 0 });
    // No longer ago than a job can last: nobody sees the end of one while the engine is down, and it can't hold up a restart.
    expect((Date.now() - Number(generations.underWay.mock.calls[0]?.[0])) / 3_600_000).toBeCloseTo(2, 1);
  });

  it("restarts only what it was given a way to", async () => {
    serve({});
    expect((await client().listRestartable()).data).toEqual([]);
    await expect(client().restartProgram("engine")).rejects.toThrow(/can't restart/);
    const restart = vi.fn(async () => "restarted" as const);
    expect((await client({ restarts: { programs: () => ["engine"], restart } }).restartProgram("engine")).data).toBe("restarted");
    expect(restart).toHaveBeenCalledWith("engine");
  });

  it("reads each queue figure the engine gives", async () => {
    serve({ "GET /readyz": { body: { ready: true, queued_jobs: 3, oldest_queued_s: 612.4 } } });
    expect((await client().getEngineHealth()).data).toMatchObject({ queued_jobs: 3, oldest_queued_s: 612.4 });
  });
});

describe("the same functions on the mock", () => {
  const client = () => createOperatorClient({ provider: createMockProvider(), env: { MOCK_ONLY: "1" }, pricing: { creditsPerUsd: 100, default: 1.3 } });

  it("has a queue whose size and age agree with the jobs it lists", async () => {
    const waiting = (await client().listJobs(100)).data.filter((entry) => entry.state === "queued");
    const health = (await client().getEngineHealth()).data;
    expect(waiting.length).toBeGreaterThan(0);
    expect(health.queued_jobs).toBe(waiting.length);
    const oldest = Math.max(...waiting.map((entry) => waitedMs(entry, Date.now()) ?? 0)) / 1000;
    expect(Math.abs((health.oldest_queued_s ?? 0) - oldest)).toBeLessThan(62); // The mock moves its queue along each minute.
  });

  it("cancels a waiting job once, unpaid, and leaves any other alone", async () => {
    const waiting = (await client().listJobs(100)).data.filter((entry) => entry.state === "queued");
    const { data } = await client().cancelJob(waiting[0]!.id);
    expect([data.cancelled, data.job && wasCancelled(data.job)]).toEqual([true, true]);
    expect((await client().cancelJob(waiting[0]!.id)).data.cancelled).toBe(false);
    expect((await client().getEngineHealth()).data.queued_jobs).toBe(waiting.length - 1);
    expect((await client().getJobDetail(waiting[0]!.id)).data.cost).toMatchObject({ status: "none", attempts: [] });
    const done = (await client().listJobs(100)).data.find((entry) => entry.state === "succeeded")!;
    expect((await client().cancelJob(done.id)).data).toMatchObject({ cancelled: false, job: { state: "succeeded" } });
    expect((await client().cancelJob("no-such-job")).data).toEqual({ cancelled: false, job: null });
  });

  it("has a job whose fee was given back, an uncertain one with its fee, and one whose answer is held", async () => {
    const jobs = (await client().listJobs(200)).data;
    const given = await Promise.all(jobs.filter((entry) => entry.state === "failed").map(async (entry) => (await client().getJobDetail(entry.id)).data));
    expect(given.some((detail) => giveBack(detail.outcome, detail.cost) === "given")).toBe(true);
    const uncertain = (await client().listUncertainJobs()).data;
    expect(uncertain.length).toBeGreaterThan(0);
    expect(uncertain.every((entry) => Number(entry.cost?.fees.fee_usd) > 0)).toBe(true);
    expect(jobs.some((entry) => entry.mode === "async" && resultHold(entry, Date.now()) === "held")).toBe(true);
  });

  it("counts storage in the shape the instance does", async () => {
    expect(Object.keys((await client().getGenerationTally()).data).sort()).toEqual(["collect_by", "lost", "stored_bytes", "stored_files", "to_collect"]);
  });
});

describe("who may cancel", () => {
  it("is an owner and a member, not a viewer", () => {
    expect([operatorCan("owner", "cancel_job"), operatorCan("member", "cancel_job"), operatorCan("viewer", "cancel_job")]).toEqual([true, true, false]);
    expect(OPERATOR_DATA_SOURCES).toMatchObject({ cancelJob: "live", getJobDetail: "live", listUncertainJobs: "live", getGenerationTally: "live" });
  });
});

describe("what happened to a job, in a sentence", () => {
  const failed = (kind: string, reason: string | null = null) => whatHappened({ state: "failed", attempts: [], failure: { kind, message: "HTTP 502 from https://orch.example.test", status_code: 502, body: "their words", payment_sent: true, reason } });

  it("says why, without the engine's or a runner's words", () => {
    expect(failed("no_capacity")).toBe("Everyone running this model was busy.");
    expect(failed("payment", "allowance_exhausted")).toBe("This account ran out of credit.");
    expect(failed("payment", "signer_unavailable")).toBe("The payment didn’t go through.");
    expect(failed("abandoned", "cancelled")).toBe("Cancelled while it waited. Nothing was paid.");
    expect(failed("something_new")).toBe("This job failed.");
  });

  it("says whether money went out for one nobody knows the end of", () => {
    const attempt = { payment_sent: true } as EngineJob["attempts"][number];
    expect(whatHappened({ state: "uncertain", failure: null, attempts: [attempt] })).toContain("was paid");
    expect(whatHappened({ state: "uncertain", failure: null, attempts: [{ ...attempt, payment_sent: false }] })).toContain("may have been paid");
  });
});
