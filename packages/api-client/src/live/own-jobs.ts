import type { EngineJob, EngineJobCost } from "../operator/types";
import { wasCancelled } from "../operator/jobs";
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
