import { creditsFor, type MarkupRule } from "../provider/types";
import type { CapabilityRun } from "../types";
import { NotAvailable } from "../generation/refusals";
import { EngineError, readJobCost, runJobRaw, type EngineConfig, type RawJobAnswer } from "./engine";

/** How long one run may take: room for a video model, inside the engine's own limit on a job. */
const RUN_TIMEOUT_S = 300;
/** The most of an answer that is handed back as it is. A larger one, or one that isn't text, is described. */
const ANSWER_MAX_BYTES = 256 * 1024;

/**
 * Runs one discovered capability with a request body of the caller's own, through `POST /v1/jobs` with the
 * person's builder key, and answers with what the runner said. Paid. One attempt only, so a request a runner
 * refuses is not tried, and paid for, on another. What it cost is read back from the engine; until the engine
 * has settled it, `credits_final` is false and `credits_charged` is 0.
 */
export async function runCapabilityLive(config: EngineConfig, app: string, request: Record<string, unknown>, pricing: MarkupRule): Promise<CapabilityRun> {
  const started = Date.now();
  const answer = await runJobRaw(config, {
    app,
    path: "",
    method: "POST",
    payload: request,
    timeout_s: RUN_TIMEOUT_S,
    max_attempts: 1,
    operation_ref: `run-${globalThis.crypto.randomUUID()}`,
  }).catch((cause: unknown) => {
    throw refused(app, cause, pricing);
  });
  const elapsed = Date.now() - started;
  const cost = answer.job_id ? await readJobCost(config, answer.job_id).catch(() => null) : null;
  const usd = Number(cost?.fees.fee_usd ?? Number.NaN);
  const settled = cost !== null && cost.status !== "pending" && Number.isFinite(usd);
  return {
    app,
    request,
    response: readAnswer(answer),
    status: answer.status,
    elapsed_ms: elapsed,
    // `creditsFor` rounds a free run to -0.
    credits_charged: settled ? Math.max(0, creditsFor(usd, app, pricing)) : 0,
    credits_final: settled,
  };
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
