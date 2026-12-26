import { costsByApp } from "../operator/costs";
import { wasCancelled } from "../operator/jobs";
import type { CostSummary, EngineJob, EngineJobCost } from "../operator/types";
import { creditsFor, markupFor, type MarkupRule, type UsageEntry, type UsageSummary } from "../provider/types";
import type { OwnJob } from "../types";

import { readJobCost, type EngineConfig } from "./engine";

/** How many costs are asked for at once. The engine answers for one job at a time. */
const COSTS_AT_ONCE = 8;

type ListedJob = Pick<EngineJob, "id" | "app" | "state" | "failure" | "created_at" | "started_at" | "completed_at" | "mode">;

/** A job as its own account sees it. Who else ran it, where, and what it was asked are left out. */
export function ownJob(job: ListedJob, cost: Pick<EngineJobCost, "status" | "fees"> | null): OwnJob {
  const settled = cost !== null && cost.status !== "pending";
  return {
    id: job.id,
    app: job.app,
    state: wasCancelled(job) ? "cancelled" : job.state,
    cost_usd: !settled ? null : cost.status === "none" ? "0" : cost.fees.fee_usd,
    created_at: job.created_at,
    started_at: job.started_at ?? (job.mode === "immediate" ? job.created_at : null),
    completed_at: job.completed_at,
  };
}

/** `GET /v1/jobs` with a person's own builder key, which lists that account's jobs and nobody else's. */
export async function listOwnJobs(config: EngineConfig, limit: number): Promise<OwnJob[]> {
  const response = await fetch(new URL(`/v1/jobs?limit=${limit}`, config.url), { headers: { Authorization: `Bearer ${config.token}` }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Engine answered ${response.status} for GET /v1/jobs`);
  const jobs = (await response.json()) as ListedJob[];
  const listed: OwnJob[] = [];
  for (let at = 0; at < jobs.length; at += COSTS_AT_ONCE) {
    listed.push(...(await Promise.all(jobs.slice(at, at + COSTS_AT_ONCE).map(async (job) => ownJob(job, (await readJobCost(config, job.id).catch(() => null)) as EngineJobCost | null)))));
  }
  return listed;
}

/** Before any engine: a summary from here is of everything the account has run. */
const THE_START = "1970-01-01T00:00:00Z";

/**
 * What an amount the network charged comes to in credits. Where the owner pays there is nothing to round up to:
 * a credit is only how a dollar amount is carried, so $0.024 stays $0.024.
 */
const creditsOf = (usd: number, app: string, pricing: MarkupRule): number =>
  pricing.inDollars ? Number((usd * markupFor(app, pricing) * pricing.creditsPerUsd).toFixed(4)) : creditsFor(usd, app, pricing);

/** What an account has spent, by capability. What is still being settled is left out until it is final. */
export function usageSummary(costs: CostSummary, pricing: MarkupRule): UsageSummary {
  const rows = costsByApp(costs, null).filter((row) => row.jobs > 0);
  const by_app = rows.map((row) => ({ app: row.id, credits: creditsOf(row.spent, row.id, pricing), jobs: row.jobs }));
  return {
    credits: Number(by_app.reduce((total, row) => total + row.credits, 0).toFixed(4)),
    wholesale: { amount: rows.reduce((total, row) => total + row.spent, 0).toFixed(6), currency: "USD" },
    jobs: rows.reduce((total, row) => total + row.jobs, 0),
    by_app,
  };
}

/** One job as an entry of the account's usage. Null for one that ended without costing anything. */
export function usageEntry(job: OwnJob, userId: string, pricing: MarkupRule): UsageEntry | null {
  const spent = Number(job.cost_usd ?? 0);
  if (job.cost_usd !== null && spent === 0 && job.state !== "succeeded") return null;
  return {
    id: job.id,
    user_id: userId,
    member_id: userId,
    // The engine doesn't say which of the person's keys a job came from.
    key_id: null,
    app: job.app,
    wholesale: { amount: spent.toFixed(6), currency: "USD" },
    credits: creditsOf(spent, job.app, pricing),
    status: job.cost_usd === null ? "pending" : job.state === "succeeded" ? "delivered" : "failed_after_payment",
    created_at: job.created_at,
  };
}

/** A person's own usage, read with their builder key: `GET /v1/costs/summary` for the totals, and their latest jobs. */
export async function readOwnUsage(config: EngineConfig, userId: string, pricing: MarkupRule, limit: number): Promise<{ summary: UsageSummary; entries: UsageEntry[] }> {
  const read = async (): Promise<CostSummary> => {
    const response = await fetch(new URL(`/v1/costs/summary?start=${encodeURIComponent(THE_START)}`, config.url), { headers: { Authorization: `Bearer ${config.token}` }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`Engine answered ${response.status} for GET /v1/costs/summary`);
    return (await response.json()) as CostSummary;
  };
  const [costs, jobs] = await Promise.all([read(), listOwnJobs(config, limit)]);
  return { summary: usageSummary(costs, pricing), entries: jobs.flatMap((job) => usageEntry(job, userId, pricing) ?? []) };
}
