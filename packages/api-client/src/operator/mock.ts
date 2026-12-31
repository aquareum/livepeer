import { MOCK_OFFERINGS, sampleCost } from "../mock/offerings";
import { cancelStoredGeneration, madeJobs, type MadeJob } from "../mock/store";
import { mockSharedKeyRuns, mockSharedKeySpending } from "../mock/shared-keys";
import { mockCustomerRuns } from "../provider/mock-customers";
import type { UsageEntry } from "../provider/types";
import type { AccessKey, BillingSettings, CostClass, CostSummary, EngineHealth, EngineJob, EngineJobCost, Fees, GenerationTally, JobCancellation, JobOutcome, OperatorJobDetail, IssuableKeyKind, KnownActor, Payment, Runner } from "./types";

const USERS = ["usr_demo_adam", "usr_demo_sam", "usr_demo_ines", "usr_demo_tomas", "usr_demo_priya"];
const NAMES: Record<string, string> = {
  usr_demo_adam: "Jo Rivera",
  usr_demo_sam: "Sam Whitfield",
  usr_demo_ines: "Inés Castellanos",
  usr_demo_tomas: "Tomás Lindqvist",
  usr_demo_priya: "Priya Raman",
};
const ORCHESTRATORS = ["https://orch-ams-2.example.test:8935", "https://gpu.northfield.example.test:8935", "https://lpt-node-7.example.test:8935"];
const APPS = MOCK_OFFERINGS.filter((offering) => offering.modes.includes("single-shot")).map((offering) => offering.app);
const HOUR = 3600_000;
/** A fixed "now" keeps mocked history stable between requests on the same day. */
const anchor = () => Math.floor(Date.now() / HOUR) * HOUR;

const fees = (usd: number, rows = 1): Fees => ({ fee_eth: (usd / 3600).toFixed(9), fee_usd: usd.toFixed(6), row_count: rows });

/** The apps a person's picture or music is queued for, which is what the instance runs as async jobs. */
const QUEUED_APPS = ["text-to-image", "image-edit", "music"];
const DAY = 24 * HOUR;
/** Waiting jobs an operator has cancelled, and when. Held in memory, as the engine would hold it. */
const cancelled = new Map<string, string>();
const WAITING = ["0193fffe-7c2e-7a10-9f3b-00a1b2c3d4e1", "0193fffd-7c2e-7a10-9f3b-00a1b2c3d4e0"] as const;

/** Two jobs in the queue: one asked for a moment ago, one a few minutes back. */
function mockWaiting(now: number): EngineJob[] {
  return WAITING.map((id, index) => {
    const ended = cancelled.get(id) ?? null;
    const created = ended ? Date.parse(ended) - (2 + index * 2) * 60_000 : Math.floor(now / 60_000) * 60_000 - (1 + index * 2) * 60_000;
    return {
      id,
      actor_id: USERS[index + 2] as string,
      tenant_id: "default",
      operation_ref: `gen_waiting_${index + 1}`,
      mode: "async",
      app: "text-to-image",
      capability: null,
      model: null,
      state: ended ? "failed" : "queued",
      category: ended ? "execution" : null,
      recovery: ended ? "final" : "resume",
      attempts: [],
      failure: ended ? { kind: "abandoned", message: "cancelled before it ran", status_code: null, body: null, payment_sent: false, reason: "cancelled" } : null,
      result: null,
      created_at: new Date(created).toISOString(),
      started_at: null,
      completed_at: ended,
    };
  });
}

export function mockCancelJob(id: string): JobCancellation {
  const job = mockJobs(ALL_SAMPLE_JOBS).find((entry) => entry.id === id) ?? null;
  if (job?.state !== "queued") return { cancelled: false, job };
  if (!cancelStoredGeneration(id)) cancelled.set(id, new Date().toISOString());
  return { cancelled: true, job: mockJobs(ALL_SAMPLE_JOBS).find((entry) => entry.id === id) ?? null };
}

/** The most jobs the engine lists, which is as far back as the sample ones are looked through. */
export const ALL_SAMPLE_JOBS = 500;

export function mockJobs(limit = 60): EngineJob[] {
  const waiting = mockWaiting(Date.now());
  return [...madeJobs().map(jobMade), ...waiting, ...mockRun(limit), ...jobsOf(mockCustomerRuns()), ...jobsOf(mockSharedKeyRuns())].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit);
}

/** A job run on this instance since it started, as the engine lists it. */
function jobMade(made: MadeJob, index: number): EngineJob {
  const orchestrator = ORCHESTRATORS[index % ORCHESTRATORS.length] as string;
  const at = (time: number | null): string | null => (time === null ? null : new Date(time).toISOString());
  const taken = made.cost > 0;
  const done = made.state === "succeeded";
  const async = made.id.startsWith("gen_");
  return {
    id: made.id,
    actor_id: made.account,
    tenant_id: "default",
    operation_ref: async ? made.id : null,
    mode: async ? "async" : "immediate",
    app: made.app,
    capability: null,
    model: null,
    state: made.state,
    category: made.state === "failed" ? "execution" : null,
    recovery: made.state === "queued" ? "resume" : made.state !== "failed" ? null : made.cancelled ? "final" : taken ? "check" : "retry",
    attempts:
      taken && made.startedAt !== null
        ? [
            {
              job_id: made.id,
              number: 1,
              runner_url: `${orchestrator}/apps/${made.app}`,
              orchestrator_url: orchestrator,
              allocation_id: `alc_${made.account}`,
              payment_sent: true,
              outcome: done ? "succeeded" : "in_flight",
              status_code: done ? 200 : null,
              started_at: new Date(made.startedAt).toISOString(),
              ended_at: at(made.endedAt),
              timings: made.endedAt === null ? null : { challenge_ms: 41, signing_ms: 66, response_ms: made.endedAt - made.startedAt },
            },
          ]
        : [],
    failure: made.state !== "failed" ? null : made.cancelled ? { kind: "abandoned", message: "cancelled before it ran", status_code: null, body: null, payment_sent: false, reason: "cancelled" } : { kind: "unreachable", message: "No runner took the job.", status_code: null, body: null, payment_sent: false, reason: null },
    result: !done ? null : async && made.endedAt !== null ? { storage: "stored", expires_at: new Date(made.endedAt + 7 * DAY).toISOString() } : { storage: "inline", expires_at: null },
    created_at: new Date(made.createdAt).toISOString(),
    started_at: async ? at(made.startedAt) : null,
    completed_at: at(made.endedAt),
  };
}

/** What the network was paid for a job on the sample list: its own cost for one run here, or its model's price. */
function costsOf(): (job: Pick<EngineJob, "id" | "app">) => number {
  const made = new Map(madeJobs().map((job) => [job.id, job.cost]));
  return (job) => made.get(job.id) ?? sampleCost(job.app);
}

/** What the sample customers or shared keys ran, as the engine lists it: each under the account it ran in. */
function jobsOf(runs: ReadonlyArray<UsageEntry>): EngineJob[] {
  return runs.map((run, index) => {
    const started = Date.parse(run.created_at);
    const failed = run.status === "failed_after_payment";
    const duration = /video/.test(run.app) ? 9600 + (index % 5) * 1400 : 1100 + (index % 6) * 240;
    const orchestrator = ORCHESTRATORS[index % ORCHESTRATORS.length] as string;
    const ended = new Date(started + duration).toISOString();
    return {
      id: run.id,
      actor_id: run.user_id,
      tenant_id: "default",
      operation_ref: null,
      mode: "immediate",
      app: run.app,
      capability: null,
      model: null,
      state: failed ? "failed" : "succeeded",
      category: failed ? "execution" : null,
      recovery: failed ? "check" : null,
      attempts: [
        {
          job_id: run.id,
          number: 1,
          runner_url: `${orchestrator}/apps/${run.app}`,
          orchestrator_url: orchestrator,
          allocation_id: `alc_${run.user_id.slice(4)}`,
          payment_sent: true,
          outcome: failed ? "unreachable" : "succeeded",
          status_code: failed ? 502 : 200,
          started_at: new Date(started + 40).toISOString(),
          ended_at: ended,
          timings: { challenge_ms: 38 + (index % 9), signing_ms: 61 + (index % 14), response_ms: duration },
        },
      ],
      failure: failed ? { kind: "unreachable", message: "The runner closed the connection before answering.", status_code: 502, body: null, payment_sent: true, reason: null } : null,
      result: failed ? null : { storage: "inline", expires_at: null },
      created_at: run.created_at,
      started_at: null,
      completed_at: ended,
    };
  });
}

/** How far apart the sample jobs are, in hours: the most the engine lists then reach across the fourteen days Home draws. */
const APART = 0.84;
/** Days ago, and on how many of every three jobs the network was paid and nothing came back: a day that lost money. */
const OUTAGES: Readonly<Record<number, number>> = { 4: 1, 9: 2 };

/** How many calendar days before today a moment was, where this runs. */
function daysAgo(at: number): number {
  const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);
  return Math.round((midnight(Date.now()) - midnight(at)) / DAY);
}

function mockRun(limit: number): EngineJob[] {
  const now = anchor();
  return Array.from({ length: limit }, (_, index) => {
    const app = APPS[(index * 7) % APPS.length] as string;
    const created = now - index * APART * HOUR - (index % 5) * 240_000;
    // Paid, then no answer: the engine can't say how it ended.
    const uncertain = index % 13 === 6 && index % 2 === 0;
    const failed = !uncertain && (index % 13 === 6 || index % ORCHESTRATORS.length < (OUTAGES[daysAgo(created)] ?? 0));
    const running = index === 0;
    const duration = /video/.test(app) ? 9200 + (index % 4) * 1800 : 900 + (index % 6) * 260;
    const async = QUEUED_APPS.includes(app);
    const waited = async ? 2_000 + (index % 4) * 9_000 : 0;
    const started = created + waited;
    const orchestrator = ORCHESTRATORS[index % ORCHESTRATORS.length] as string;
    const id = `0193${(4096 + index).toString(16)}-7c2e-7a10-9f3b-${(0xa1b2c3d4e5 + index * 977).toString(16).padStart(12, "0")}`;
    return {
      id,
      actor_id: USERS[index % USERS.length] as string,
      tenant_id: "default",
      operation_ref: async ? `gen_${index}` : null,
      mode: async ? "async" : "immediate",
      app,
      capability: null,
      model: null,
      state: running ? "running" : uncertain ? "uncertain" : failed ? "failed" : "succeeded",
      category: failed ? "execution" : uncertain ? "execution" : null,
      recovery: failed ? "check" : uncertain ? "check" : null,
      attempts: [
        {
          job_id: id,
          number: 1,
          runner_url: `${orchestrator}/apps/${app}`,
          orchestrator_url: orchestrator,
          allocation_id: `alc_${(USERS[index % USERS.length] as string).slice(9)}`,
          payment_sent: true,
          outcome: running ? "in_flight" : uncertain ? "http" : failed ? "unreachable" : "succeeded",
          status_code: running ? null : failed || uncertain ? 502 : 200,
          started_at: new Date(started + 40).toISOString(),
          ended_at: running ? null : new Date(started + duration).toISOString(),
          timings: running ? null : { challenge_ms: 38 + (index % 9), signing_ms: 61 + (index % 14), response_ms: duration },
        },
      ],
      failure: failed || uncertain
        ? { kind: uncertain ? "runner_error" : "unreachable", message: uncertain ? `HTTP 502 from ${orchestrator}/apps/${app}` : "The runner closed the connection before answering.", status_code: 502, body: null, payment_sent: true, reason: null }
        : null,
      result: running || failed || uncertain ? null : async ? { storage: "stored", expires_at: new Date(started + duration + 7 * DAY).toISOString() } : { storage: "inline", expires_at: null },
      created_at: new Date(created).toISOString(),
      started_at: async ? new Date(started).toISOString() : null,
      completed_at: running ? null : new Date(started + duration).toISOString(),
    };
  });
}

/**
 * Which mocked accounts are suspended. Held in memory, as the engine holds an allocation's status: suspending or
 * resuming one is seen by the next read, as it is on the live engine.
 */
const suspended = new Set<string>(["usr_demo_tomas"]);

export function setMockActorStatus(actorId: string, status: "active" | "paused"): void {
  if (status === "paused") suspended.add(actorId);
  else suspended.delete(actorId);
}

export function mockActors(): KnownActor[] {
  const now = anchor();
  const people = USERS.map((actor, index): KnownActor => ({
    tenant_id: "default",
    actor_id: actor,
    label: NAMES[actor] ?? actor,
    name: null,
    allocation: {
      grant_id: index % 2 === 0 ? "grt_launch" : "grt_studio_partners",
      allocation_id: `alc_${actor.slice(9)}`,
      currency: "USD",
      status: suspended.has(actor) ? "paused" : "active",
      created_at: new Date(now - (60 - index * 9) * 24 * HOUR).toISOString(),
      updated_at: new Date(now - index * 5 * HOUR).toISOString(),
      label: NAMES[actor] ?? actor,
    },
    first_seen_at: new Date(now - (58 - index * 9) * 24 * HOUR).toISOString(),
    last_seen_at: new Date(now - index * 3.4 * HOUR).toISOString(),
    allotted: true,
  }));
  const runs = mockSharedKeyRuns();
  // The engine knows a shared key's account by its id and nothing else.
  const keys = [...mockSharedKeySpending().keys()].map((actor): KnownActor => {
    const own = runs.filter((run) => run.user_id === actor);
    return { tenant_id: "default", actor_id: actor, label: "", name: null, allocation: null, first_seen_at: own.at(-1)?.created_at ?? null, last_seen_at: own[0]?.created_at ?? null, allotted: true };
  });
  return [...people, ...keys];
}

const keys: AccessKey[] = [
  { key_id: "key_01", kind: "tenant_admin", actor_id: "operator", tenant_id: "default", permissions: [], label: "console", created_at: "2026-08-19T08:40:00Z", revoked_at: null },
  { key_id: "key_02", kind: "auditor", actor_id: "console-reader", tenant_id: "default", permissions: [], label: "console reader", created_at: "2026-08-19T08:41:00Z", revoked_at: null },
  ...USERS.map((actor, index): AccessKey => ({
    key_id: `key_${String(index + 3).padStart(2, "0")}`,
    kind: "actor",
    actor_id: actor,
    tenant_id: "default",
    permissions: ["jobs.run", "jobs.read", "costs.read"],
    label: `${NAMES[actor]} · app`,
    created_at: new Date(Date.UTC(2026, 8, 2 + index * 9, 10)).toISOString(),
    revoked_at: null,
  })),
  // A workspace is one actor, so its keys are that actor's.
  { key_id: "key_northlight_render", kind: "actor", actor_id: "wsp_northlight", tenant_id: "default", permissions: ["jobs.run", "jobs.read", "costs.read"], label: "Render queue", created_at: "2026-10-21T10:05:00Z", revoked_at: null },
];
let keySequence = keys.length;

export const mockKeys = (): AccessKey[] => keys.map((key) => ({ ...key }));

export function mockIssueKey(input: { actor_id: string; label: string; kind: IssuableKeyKind }): { key: AccessKey; token: string } {
  keySequence += 1;
  const key: AccessKey = {
    key_id: `key_${String(keySequence).padStart(2, "0")}`,
    kind: input.kind,
    actor_id: input.actor_id,
    tenant_id: "default",
    permissions: input.kind === "actor" ? ["jobs.run", "jobs.read", "costs.read"] : [],
    label: input.label,
    created_at: new Date().toISOString(),
    revoked_at: null,
  };
  keys.unshift(key);
  const body = Array.from({ length: 36 }, (_, index) => "abcdefghjkmnpqrstuvwxyz23456789"[(index * 13 + keySequence * 29) % 31]).join("");
  return { key: { ...key }, token: `lpk_${body}` };
}

export function mockRevokeKey(keyId: string): AccessKey | null {
  const key = keys.find((entry) => entry.key_id === keyId);
  if (!key) return null;
  key.revoked_at = new Date().toISOString();
  return { ...key };
}

/** What one job cost, and what became of it, as the engine and the instance's own record would say. */
export function mockJobDetail(id: string): OperatorJobDetail {
  const job = mockJobs(ALL_SAMPLE_JOBS).find((entry) => entry.id === id);
  if (!job) return { cost: null, outcome: null };
  const none = fees(0, 0);
  const paid = job.attempts.length > 0;
  const total = paid ? fees(costsOf()(job)) : none;
  const cls: CostClass = job.state === "running" || job.state === "queued" ? "pending" : job.state === "failed" ? "failed_after_payment" : job.state === "uncertain" ? "uncertain" : "delivered";
  const pending = cls === "pending";
  const cost: EngineJobCost = {
    status: pending ? "pending" : paid ? "observed" : "none",
    fees: pending ? none : total,
    billable: cls === "delivered" ? total : none,
    attempts: paid ? [{ attempt_number: 1, cost_class: cls, fees: pending ? none : total }] : [],
  };
  const lostFee = job.state === "failed" && paid;
  const outcome: JobOutcome | null =
    job.mode === "immediate"
      ? null
      : {
          job_id: id,
          state: job.state === "uncertain" ? "failed" : job.state,
          failure_code: job.state === "uncertain" ? "outcome_unknown" : job.state !== "failed" ? null : paid ? "failed" : "cancelled",
          ended_at: job.completed_at,
          settle_at: null,
          given_back_at: lostFee && job.completed_at ? new Date(Date.parse(job.completed_at) + 3 * 60_000).toISOString() : null,
        };
  return { cost, outcome };
}

export function mockTally(): GenerationTally {
  return { to_collect: 1, collect_by: new Date(anchor() + 6 * DAY).toISOString(), lost: 0, stored_files: 1284, stored_bytes: 5_613_000_000 };
}

export const mockCostSummary = (start: string, end: string, actorId?: string): CostSummary => summaryOf(mockJobs(ALL_SAMPLE_JOBS), costsOf(), start, end, actorId);

function summaryOf(all: ReadonlyArray<EngineJob>, costOf: (job: EngineJob) => number, start: string, end: string, actorId?: string): CostSummary {
  const jobs = all.filter((job) => job.created_at >= start && job.created_at < end && job.attempts.length > 0 && (!actorId || job.actor_id === actorId));
  const empty = (): Record<CostClass, number> => ({ delivered: 0, failed_after_payment: 0, uncertain: 0, pending: 0 });
  // Each class keeps its total and how many cost rows made it up, as the engine's `row_count` does.
  const totals = { usd: empty(), rows: empty() };
  const byApp = new Map<string, typeof totals>();
  for (const job of jobs) {
    const cls: CostClass = job.state === "running" ? "pending" : job.state === "failed" ? "failed_after_payment" : job.state === "uncertain" ? "uncertain" : "delivered";
    const usd = costOf(job);
    const row = byApp.get(job.app) ?? { usd: empty(), rows: empty() };
    for (const sum of [totals, row]) {
      sum.usd[cls] += usd;
      sum.rows[cls] += 1;
    }
    byApp.set(job.app, row);
  }
  const toFees = (sum: typeof totals) =>
    Object.fromEntries((Object.keys(sum.usd) as CostClass[]).map((cls) => [cls, fees(sum.usd[cls], sum.rows[cls])])) as Record<CostClass, Fees>;
  return {
    start,
    end,
    by_class: toFees(totals),
    jobs_with_cost: jobs.filter((job) => job.state !== "running").length,
    jobs_pending: jobs.filter((job) => job.state === "running").length,
    by_app: Object.fromEntries([...byApp].map(([app, row]) => [app, toFees(row)])),
  };
}

/** When the sample instance began, and what it had spent by now: its funds' own figures (`provider/mock.ts`). */
const BEGAN = Date.parse("2026-08-19T08:45:00Z");
const SPENT_IN_ALL_USD = 276.58;

/**
 * Every sample job since the sample instance began, for statements: those there are, and the same ones again further back, at
 * prices that bring all that was spent to what the sample funds say was. Worked out once, so a month that has ended stays as it was.
 */
let past: { jobs: EngineJob[]; costs: Map<string, number> } | null = null;

function samplePast(): NonNullable<typeof past> {
  if (past) return past;
  const now = Date.now();
  const own = new Set(madeJobs().map(({ id }) => id));
  const recent = mockJobs(ALL_SAMPLE_JOBS).filter((job) => !own.has(job.id) && job.attempts.length > 0);
  const oldest = Date.parse(recent.at(-1)?.created_at ?? new Date(now).toISOString());
  const span = (Math.floor((now - oldest) / DAY) + 1) * DAY;
  const before = Array.from({ length: Math.max(0, Math.ceil((now - BEGAN) / span) - 1) }, (_, index) => index + 1)
    .flatMap((times) => recent.filter((job) => job.state !== "running").map((job) => ({ ...job, id: `${job.id}-${times}`, created_at: new Date(Date.parse(job.created_at) - times * span).toISOString() })))
    .filter((job) => Date.parse(job.created_at) >= BEGAN);
  const spent = (jobs: ReadonlyArray<EngineJob>) => jobs.reduce((sum, job) => sum + (job.state === "running" ? 0 : sampleCost(job.app)), 0);
  const price = before.length > 0 ? Math.max(0, SPENT_IN_ALL_USD - spent(recent)) / spent(before) : 0;
  past = { jobs: [...recent, ...before], costs: new Map([...recent.map((job) => [job.id, sampleCost(job.app)] as const), ...before.map((job) => [job.id, sampleCost(job.app) * price] as const)]) };
  return past;
}

/** `mockCostSummary` with the months before the sample jobs. */
export function mockCostsSince(start: string, end: string, actorId?: string): CostSummary {
  const { jobs, costs } = samplePast();
  const now = costsOf();
  return summaryOf([...madeJobs().map(jobMade), ...jobs], (job) => costs.get(job.id) ?? now(job), start, end, actorId);
}

export function mockHealth(): EngineHealth {
  const made = madeJobs().map(jobMade);
  const waiting = [...made, ...mockWaiting(Date.now())].filter((job) => job.state === "queued");
  return {
    ready: true,
    discovery_fresh: true,
    discovery_observed_at: new Date(Date.now() - 21_000).toISOString(),
    discovery_error: null,
    cost_sync_at: new Date(Date.now() - 140_000).toISOString(),
    cost_sync_error: null,
    running_jobs: 1 + made.filter((job) => job.state === "running").length,
    queued_jobs: waiting.length,
    oldest_queued_s: waiting.length === 0 ? null : Math.max(...waiting.map((job) => (Date.now() - Date.parse(job.created_at)) / 1000)),
    cost_sync_set_aside: 0,
    costs_pending_too_long: 0,
    oldest_pending_cost_s: null,
    payments_without_id: 0,
    role: "both",
    version: "mock",
  };
}

/** Runner descriptions in the shape the live engine returns (the standard envelope). */
const envelope = (name: string, source: string, limits?: { context_tokens: number }) => JSON.stringify({ runner_contract: 1, model: { name, source }, ...(limits ? { limits } : {}) });
const MOCK_RUNNER_METADATA: Record<string, string> = {
  chat: envelope("qwen3.8-27b", "hf:Qwen/Qwen3.8-27B-AWQ", { context_tokens: 32768 }),
  "text-to-video": envelope("Wan-AI/Wan2.2-T2V-A14B", "hf:Wan-AI/Wan2.2-T2V-A14B"),
  "image-to-video": envelope("Wan-AI/Wan2.2-I2V-A14B", "hf:Wan-AI/Wan2.2-I2V-A14B"),
  "text-to-image": envelope("black-forest-labs/FLUX.2-klein-4B", "hf:black-forest-labs/FLUX.2-klein-4B"),
  "image-edit": envelope("ZhengPeng7/BiRefNet", "hf:ZhengPeng7/BiRefNet"),
  music: envelope("ACE-Step/Ace-Step1.5", "hf:ACE-Step/Ace-Step1.5"),
  "text-to-speech": envelope("kokoro", "hf:hexgrad/Kokoro-82M"),
  transcription: envelope("openai/whisper-large-v3-turbo", "hf:openai/whisper-large-v3-turbo"),
};

export function mockRunners(app: string): Runner[] {
  const offering = MOCK_OFFERINGS.find((entry) => entry.app === app);
  if (!offering) return [];
  return Array.from({ length: offering.runner_count }, (_, index) => {
    const orchestrator = ORCHESTRATORS[index % ORCHESTRATORS.length] as string;
    return {
      url: `${orchestrator}/apps/${app}/${index + 1}`,
      app,
      mode: offering.modes[0] ?? null,
      orchestrator_url: orchestrator,
      capacity: 2,
      capacity_available: index < offering.ready_count ? 1 + (index % 2) : 0,
      capacity_used: index < offering.ready_count ? 1 - (index % 2) : 2,
      price_info: offering.rate_low ? { price: offering.rate_low.amount, price_usd: offering.rate_low.price_usd, unit: offering.rate_low.unit, currency: "wei" } : null,
      observed_at: offering.observed_at,
      version: "0.3.0",
      gpu: { id: `GPU-${index}`, name: index % 2 === 0 ? "NVIDIA RTX 4090" : "NVIDIA L40S", vram_mb: index % 2 === 0 ? 24564 : 46068 },
      openapi_url: null,
      metadata: MOCK_RUNNER_METADATA[app] ?? null,
    };
  });
}

const payments: Payment[] = [
  { id: "pay_9f31", user_id: "usr_demo_ines", user_name: "Inés Castellanos", description: "Studio plan, November", amount: { amount: "68.00", currency: "USD" }, status: "paid", created_at: "2026-11-11T16:22:00Z", invoice_id: "inv_2026_0412" },
  { id: "pay_9e80", user_id: "usr_demo_priya", user_name: "Priya Raman", description: "Creator plan, November", amount: { amount: "18.00", currency: "USD" }, status: "paid", created_at: "2026-11-05T13:47:00Z", invoice_id: "inv_2026_0398" },
  { id: "pay_9e12", user_id: "usr_demo_adam", user_name: "Jo Rivera", description: "2,500 credits", amount: { amount: "25.00", currency: "USD" }, status: "paid", created_at: "2026-11-03T09:10:00Z", invoice_id: "inv_2026_0391" },
  { id: "pay_9d77", user_id: "usr_demo_tomas", user_name: "Tomás Lindqvist", description: "Creator plan, November", amount: { amount: "18.00", currency: "USD" }, status: "failed", created_at: "2026-10-28T09:05:00Z", invoice_id: null },
  { id: "pay_9c05", user_id: "usr_demo_ines", user_name: "Inés Castellanos", description: "Studio plan, October", amount: { amount: "68.00", currency: "USD" }, status: "paid", created_at: "2026-10-11T16:22:00Z", invoice_id: "inv_2026_0344" },
];

export const mockPayments = (): Payment[] => payments.map((payment) => ({ ...payment }));

export function mockRefund(paymentId: string): Payment | null {
  const payment = payments.find((entry) => entry.id === paymentId);
  if (!payment || payment.status !== "paid") return null;
  payment.status = "refunded";
  return { ...payment };
}

let billing: BillingSettings = { processor: { connected: false, name: null }, currency: "USD", collect_tax: false, tax_region: null };
export const mockBilling = (): BillingSettings => ({ ...billing, processor: { ...billing.processor } });
export function mockUpdateBilling(patch: Partial<BillingSettings>): BillingSettings {
  billing = { ...billing, ...patch };
  return mockBilling();
}

const blocked = new Set<string>();
export const mockIsBlocked = (orchestrator: string) => blocked.has(orchestrator);
export function mockSetBlocked(orchestrator: string, value: boolean): void {
  if (value) blocked.add(orchestrator);
  else blocked.delete(orchestrator);
}

export const mockUserName = (actor: string) => NAMES[actor] ?? actor;
