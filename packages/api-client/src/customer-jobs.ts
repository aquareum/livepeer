import { isSharedAccount } from "./shared-account";
import { read, type OperatorEngine } from "./operator/live";
import type { EngineJobCost } from "./operator/types";

/**
 * What each of an app's customers costs (`docs/customer-costs.md`). An app that serves many of them through one shared
 * key says who a request is for. The engine records a job against the key's account and no further (R10), so who it was
 * for is kept here, beside a copy of the engine's final figure for it. Nothing is charged or refused from it.
 */
export interface CustomerJob {
  /** The generation's id, or the job's for one run directly. */
  id: string;
  /** The engine's id for the job. Null until it is known. */
  job_id: string | null;
  /** The shared key's account. */
  account_id: string;
  /** The app's own id for its customer. Null: it named none. */
  customer: string | null;
  app: string;
  created_at: string;
  /** What the network was paid, in dollars. Null until the engine's figure is final. */
  cost_usd: number | null;
  /** The part of it with nothing to show. */
  failed_usd: number;
  /** When its cost is next asked for. Null: it is final, or it was given up on. */
  check_at: string | null;
}

/** What one customer of one shared key cost over a time. */
export interface CustomerCost {
  account_id: string;
  customer: string | null;
  /** Jobs that were paid for. */
  jobs: number;
  cost_usd: number;
  failed_usd: number;
  /** Jobs whose cost isn't final, which are in none of the others. */
  pending: number;
}

export interface CustomerCosts {
  /** Most spent first. */
  customers: CustomerCost[];
  /** The first job there is a record of. Null with none. Anything run before it was never counted. */
  since: string | null;
}

/** What becomes of a job as the engine settles it. */
export type JobChange = Partial<Pick<CustomerJob, "job_id" | "cost_usd" | "failed_usd" | "check_at">>;

/** Jobs kept with what they cost, whoever they were for. The cost round fills it in. */
export interface CostedJobs {
  /** The ones whose cost is due to be asked for, the longest due first. */
  due(now: Date, limit: number): Promise<Array<Pick<CustomerJob, "id" | "job_id" | "created_at" | "check_at">>>;
  change(id: string, change: JobChange): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface CustomerJobStore extends CostedJobs {
  /** Adds one, unless it is there already. */
  add(job: CustomerJob): Promise<void>;
  /** Costs by key and customer, of jobs made from one moment and before another. With `accountId`, one key's alone. */
  costs(filter: { from: Date; until: Date; accountId?: string }): Promise<CustomerCosts>;
  /** Who each of these jobs was for, by the engine's id. One that named nobody is left out. */
  customersOf(jobIds: ReadonlyArray<string>): Promise<Record<string, string>>;
  /** Takes a customer's id off everything kept for a key. What it cost stays, under nobody. Answers with how many. */
  forget(accountId: string, customer: string): Promise<number>;
}

/** How soon a new job's cost is first asked for. */
export const FIRST_LOOK_MS = 30_000;
const SLOWEST_MS = 3600_000;
/** After this long the engine isn't asked again, and the job stays among those not counted. */
const GIVE_UP_MS = 30 * 24 * 3600_000;

/** A job a shared key has just started, as it is first kept. Null for anyone else's: only a shared key has customers. */
export function startedFor(job: Pick<CustomerJob, "id" | "job_id" | "account_id" | "customer" | "app">, now = Date.now()): CustomerJob | null {
  if (!isSharedAccount(job.account_id)) return null;
  return { ...job, created_at: new Date(now).toISOString(), cost_usd: null, failed_usd: 0, check_at: new Date(now + FIRST_LOOK_MS).toISOString() };
}

/** An engine's final figure as it is kept. Null while it isn't final, or has no dollars. */
export function settledCost(cost: EngineJobCost): Pick<CustomerJob, "cost_usd" | "failed_usd"> | null {
  if (cost.status === "none") return { cost_usd: 0, failed_usd: 0 };
  const total = Number(cost.fees.fee_usd ?? Number.NaN);
  if (cost.status === "pending" || !Number.isFinite(total)) return null;
  const failed = cost.attempts.filter(({ cost_class }) => cost_class === "failed_after_payment" || cost_class === "uncertain").reduce((sum, { fees }) => sum + Number(fees.fee_usd ?? 0), 0);
  return { cost_usd: total, failed_usd: Math.min(failed, total) };
}

export interface CustomerCostRoundOptions {
  store: CostedJobs;
  /** Reads with the reader token. */
  engine: OperatorEngine;
  /** The engine's job behind a generation: null while it has none, and undefined when the generation is gone. */
  jobBehind: (generationId: string) => Promise<string | null | undefined>;
  report: (message: string) => void;
  now?: () => number;
}

/** How many are looked at in one round, and at once. */
const A_ROUND = 500;
const AT_ONCE = 8;

/** Asks the engine what the jobs that are due have cost, and keeps each figure once it is final. Safe to run on several servers at once. */
export async function runCustomerCostRound({ store, engine, jobBehind, report, now = Date.now }: CustomerCostRoundOptions): Promise<void> {
  const due = await store.due(new Date(now()), A_ROUND);
  const look = async (job: Pick<CustomerJob, "id" | "job_id" | "created_at">): Promise<void> => {
    const jobId = job.job_id ?? (await jobBehind(job.id));
    // The generation is gone and never had a job: nothing was started.
    if (jobId === undefined) return store.remove(job.id);
    const age = now() - Date.parse(job.created_at);
    const later = age > GIVE_UP_MS ? null : new Date(now() + Math.min(SLOWEST_MS, Math.max(FIRST_LOOK_MS, age / 2))).toISOString();
    if (jobId === null) return store.change(job.id, { check_at: later });
    // Put off before asking, so one the engine can't answer for isn't asked about every round.
    await store.change(job.id, { job_id: jobId, check_at: later });
    const { state } = await read.job(engine, jobId);
    // A job that hasn't run has cost nothing yet, which isn't what it will have cost.
    if (state === "queued" || state === "running") return;
    const settled = settledCost(await read.jobCost(engine, jobId));
    if (settled) await store.change(job.id, { ...settled, check_at: null });
  };
  let failed = 0;
  const waiting = [...due];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let job = waiting.shift(); job; job = waiting.shift()) await look(job).catch(() => { failed += 1; });
  }));
  if (failed > 0) report(`the cost of ${failed} of ${due.length} jobs couldn't be read, and is asked for again later`);
}

const bySpend = (a: CustomerCost, b: CustomerCost): number => b.cost_usd - a.cost_usd || b.jobs - a.jobs || b.pending - a.pending || (a.customer ?? "").localeCompare(b.customer ?? "");

/** Kept in memory, for tests and an instance on sample data. */
export function memoryCustomerJobs(seed: ReadonlyArray<CustomerJob> = []): CustomerJobStore {
  const rows = new Map(seed.map((job) => [job.id, { ...job }]));
  return {
    async add(job) {
      if (!rows.has(job.id)) rows.set(job.id, { ...job });
    },
    async due(now, limit) {
      return [...rows.values()].filter(({ check_at }) => check_at !== null && Date.parse(check_at) <= now.getTime()).sort((a, b) => (a.check_at ?? "").localeCompare(b.check_at ?? "")).slice(0, limit).map((row) => ({ ...row }));
    },
    async change(id, change) {
      const row = rows.get(id);
      if (row) Object.assign(row, change);
    },
    async remove(id) {
      rows.delete(id);
    },
    async costs({ from, until, accountId }) {
      const all = [...rows.values()].filter((row) => accountId === undefined || row.account_id === accountId);
      const sums = new Map<string, CustomerCost>();
      for (const row of all) {
        const at = Date.parse(row.created_at);
        if (at < from.getTime() || at >= until.getTime()) continue;
        const key = JSON.stringify([row.account_id, row.customer]);
        const sum = sums.get(key) ?? { account_id: row.account_id, customer: row.customer, jobs: 0, cost_usd: 0, failed_usd: 0, pending: 0 };
        sums.set(key, { ...sum, jobs: sum.jobs + ((row.cost_usd ?? 0) > 0 ? 1 : 0), cost_usd: sum.cost_usd + (row.cost_usd ?? 0), failed_usd: sum.failed_usd + row.failed_usd, pending: sum.pending + (row.cost_usd === null ? 1 : 0) });
      }
      return { customers: [...sums.values()].sort(bySpend), since: all.map(({ created_at }) => created_at).sort()[0] ?? null };
    },
    async customersOf(jobIds) {
      const asked = new Set(jobIds);
      return Object.fromEntries([...rows.values()].flatMap(({ job_id, customer }) => (job_id && customer !== null && asked.has(job_id) ? [[job_id, customer]] : [])));
    },
    async forget(accountId, customer) {
      const theirs = [...rows.values()].filter((row) => row.account_id === accountId && row.customer === customer);
      for (const row of theirs) row.customer = null;
      return theirs.length;
    },
  };
}
