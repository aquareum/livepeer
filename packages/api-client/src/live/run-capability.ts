import { creditsFor, settledUsd, type MarkupRule } from "../provider/types";
import type { CapabilityRun, RunCost } from "../types";
import { NotAvailable } from "../generation/refusals";
import { EngineError, readJob, readJobCost, runJobRaw, type EngineConfig, type RawJobAnswer } from "./engine";

/** How long one run may take: room for a video model, inside the engine's own limit on a job. */
const RUN_TIMEOUT_S = 300;
/** The most of an answer that is handed back as it is. A larger one, or one that isn't text, is described. */
const ANSWER_MAX_BYTES = 256 * 1024;

/**
 * Runs one discovered capability with a request body of the caller's own, through `POST /v1/jobs` with the
 * person's builder key, and answers with what the runner said. Paid. One attempt only, so a request a runner
 * refuses is not tried, and paid for, on another. What it cost is read back from the engine; until the engine
 * has settled it, `credits_final` is false and `credits_charged` is 0. `started` is told the job, once there is one.
 */
export async function runCapabilityLive(config: EngineConfig, app: string, request: Record<string, unknown>, pricing: MarkupRule, started?: (jobId: string) => Promise<void>): Promise<CapabilityRun> {
  const began = Date.now();
  const answer = await runJobRaw(config, {
    app,
    path: "",
    method: "POST",
    payload: request,
    timeout_s: RUN_TIMEOUT_S,
    max_attempts: 1,
    operation_ref: `run-${globalThis.crypto.randomUUID()}`,
  }).catch(async (cause: unknown) => {
    // A runner that was reached and failed may have been paid.
    if (cause instanceof EngineError && cause.jobId) await started?.(cause.jobId);
    throw refused(app, cause, pricing);
  });
  const elapsed = Date.now() - began;
  if (answer.job_id) await started?.(answer.job_id);
  const cost = answer.job_id ? await readRunCost(config, answer.job_id, app, pricing).catch(() => UNSETTLED) : UNSETTLED;
  return {
    job_id: answer.job_id || null,
    app,
    request,
    response: readAnswer(answer),
    status: answer.status,
    elapsed_ms: elapsed,
    ...cost,
  };
}

const UNSETTLED: RunCost = { credits_charged: 0, credits_final: false };

/** What a run cost, from `GET /v1/jobs/{id}/cost` with the person's own key, which reads nobody else's jobs. */
export async function readRunCost(config: EngineConfig, jobId: string, app: string, pricing: MarkupRule): Promise<RunCost> {
  const cost = await readJobCost(config, jobId);
  const usd = Number(cost.fees.fee_usd ?? Number.NaN);
  return cost.status !== "pending" && Number.isFinite(usd) ? { credits_charged: charged(usd, app, pricing), credits_final: true } : UNSETTLED;
}

/** What a settled run is charged. `creditsFor` rounds a free run to -0. */
const charged = (usd: number, app: string, pricing: MarkupRule): number => Math.max(0, creditsFor(settledUsd(usd), app, pricing));

/** The same for a run made earlier, by its job. Null when the key's own account has no such job. */
export async function readRunCostById(config: EngineConfig, jobId: string, pricing: MarkupRule): Promise<RunCost | null> {
  try {
    const { app } = await readJob(config, jobId);
    return await readRunCost(config, jobId, app ?? "", pricing);
  } catch (cause) {
    if (cause instanceof EngineError && (cause.status === 404 || cause.status === 403)) return null;
    throw cause;
  }
}

/**
 * Words for a run that got no runner's answer. The engine names no job when it refuses before one starts, so
 * nothing was charged; a run that timed out may have reached a runner.
 */
function refused(app: string, cause: unknown, pricing: MarkupRule): unknown {
  if (cause instanceof DOMException && cause.name === "TimeoutError") return new NotAvailable(app, "No answer came back in time. You may have been charged.");
  if (!(cause instanceof EngineError)) return cause;
  if (cause.status === 402) return new NotAvailable(app, `There ${pricing.inDollars ? "isn’t enough budget" : "aren’t enough credits"} for this, so nothing was sent or charged.`);
  if (cause.status === 404 || cause.status === 503) return new NotAvailable(app, "No compute operator could take this right now, so nothing was charged.");
  if (cause.status === 400 || cause.status === 422) return new NotAvailable(app, "The engine didn’t accept this request, so nothing was sent or charged.");
  return cause;
}

/** A runner's answer as data: JSON as JSON, text as text, and anything else (or anything large) by its type and size. */
export function readAnswer(answer: Pick<RawJobAnswer, "content_type" | "body">): unknown {
  const type = answer.content_type.toLowerCase();
  const text = /json|^text\//.test(type) && answer.body.byteLength <= ANSWER_MAX_BYTES ? new TextDecoder().decode(answer.body) : null;
  if (text === null) return { content_type: answer.content_type || null, size_bytes: answer.body.byteLength };
  if (!type.includes("json")) return text;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}
