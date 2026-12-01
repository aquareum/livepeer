import type { CostClass, EngineJob, EngineJobCost, JobOutcome } from "./types";

/** A job that has waited this long, in seconds, needs an operator: the queue isn't being drained. */
export const LONG_WAIT_S = 10 * 60;

const ms = (at: string | null | undefined): number | null => (at ? Date.parse(at) : null);

/** Whether someone ended a job while it waited, which is not a failure. */
export const wasCancelled = (job: Pick<EngineJob, "state" | "failure">): boolean => job.state === "failed" && job.failure?.reason === "cancelled";

/** How long an async job waited for a worker, or has so far. Null for an immediate job, which never waits. */
export function waitedMs(job: Pick<EngineJob, "mode" | "state" | "created_at" | "started_at" | "completed_at">, now: number): number | null {
  if (job.mode !== "async") return null;
  const until = ms(job.started_at) ?? ms(job.completed_at) ?? (job.state === "queued" ? now : null);
  return until === null ? null : Math.max(0, until - Date.parse(job.created_at));
}

/** How long a job ran, once it has ended. Null for one that never started: its time was all waiting. */
export function ranMs(job: Pick<EngineJob, "mode" | "created_at" | "started_at" | "completed_at">): number | null {
  const end = ms(job.completed_at);
  const start = ms(job.started_at) ?? (job.mode === "async" ? null : Date.parse(job.created_at));
  return end === null || start === null ? null : Math.max(0, end - start);
}

/** Where a job's answer is: held by the engine, held and since dropped, or never kept. Null while there is none. */
export function resultHold(job: Pick<EngineJob, "state" | "result">, now: number): "held" | "dropped" | "not_kept" | null {
  if (!job.result) return null;
  // A stored answer on a job that didn't succeed is one that was too large to keep.
  if (job.result.storage !== "stored" || job.state !== "succeeded") return "not_kept";
  const until = ms(job.result.expires_at);
  return until !== null && until <= now ? "dropped" : "held";
}

/** The classes a job's attempts were costed under, in the engine's order and each once. */
export const costClasses = (cost: EngineJobCost): CostClass[] => [...new Set(cost.attempts.map((attempt) => attempt.cost_class))];

/**
 * Whether what a failure cost went back to the person (G7). `operator` is one nobody can say the end of, which
 * is never given back by itself. Null when there is nothing to say: the job isn't this instance's, or nothing was lost.
 */
export function giveBack(outcome: JobOutcome | null, cost: EngineJobCost | null): "given" | "due" | "operator" | "not" | null {
  if (!outcome || outcome.state !== "failed") return null;
  if (outcome.given_back_at) return "given";
  if (outcome.settle_at) return "due";
  if (cost?.status === "none") return null;
  if (outcome.failure_code === "outcome_unknown") return "operator";
  return cost && cost.status !== "pending" && cost.fees.row_count > 0 ? "not" : null;
}
