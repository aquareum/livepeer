import type { Allowance, Offering } from "../types";

export interface EngineConfig {
  url: string;
  /** Bearer token: the least powerful one that works for the call. Server-side only. */
  token?: string;
}

export class EngineError extends Error {
  readonly status: number;
  /** The engine's own name for the refusal, where it gives one, such as `operation_in_progress`. */
  readonly code: string | null;

  constructor(status: number, message: string, code: string | null = null) {
    super(message);
    this.name = "EngineError";
    this.status = status;
    this.code = code;
  }
}

async function get<T>(config: EngineConfig, path: string): Promise<T> {
  const response = await fetch(new URL(path, config.url), {
    headers: config.token ? { Authorization: `Bearer ${config.token}` } : {},
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new EngineError(response.status, `Engine answered ${response.status} for GET ${path}`);
  }
  return (await response.json()) as T;
}

export function listRunnerMetadata(config: EngineConfig, app: string) {
  return get<import("../operator/types").Runner[]>(config, `/v1/runners?app=${encodeURIComponent(app)}`);
}

/** The part of the engine's `JobRequest` this app sends. The engine refuses fields it doesn't know. */
export interface JobRequestBody {
  app: string;
  path: string;
  method: "POST";
  payload: Record<string, unknown>;
  timeout_s: number;
  max_attempts: number;
  /** The retry key: at most one job per reference reaches a runner, so a repeat is never charged twice. */
  operation_ref: string;
}

/** A runner's answer to one job, as the engine passes it on. */
export interface RawJobAnswer {
  /** The engine's id for the job, for reading back what it cost. Null if the engine named none. */
  job_id: string | null;
  status: number;
  content_type: string;
  body: Uint8Array;
}

/**
 * POST /v1/jobs, answered with the status, content type and body the engine hands back. Paid, like
 * `runJobLive`. A job that ran and failed is an answer too: the engine names it in `Livepeer-Job-Id` and says
 * why in its problem body, with a runner's own 4xx status when the runner refused the request. Only the
 * engine's refusals before any job (no such app, no allowance, a bad request) throw. The engine at the pin
 * refuses `return_http_errors` outside a stream, so it is never sent.
 */
export async function runJobRaw(config: EngineConfig, body: JobRequestBody): Promise<RawJobAnswer> {
  if (!config.token) throw new EngineError(401, "A job needs a builder key.");
  const response = await fetch(new URL("/v1/jobs", config.url), {
    method: "POST",
    headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout((body.timeout_s + 5) * 1000),
  });
  const jobId = response.headers.get("livepeer-job-id");
  if (!jobId && !response.ok) {
    throw new EngineError(response.status, `Engine answered ${response.status} for POST /v1/jobs (${body.app})`, await problemCode(response));
  }
  return { job_id: jobId, status: response.status, content_type: response.headers.get("content-type") ?? "", body: new Uint8Array(await response.arrayBuffer()) };
}

/** The `code` of an engine refusal's body, where it has one. */
async function problemCode(response: Response): Promise<string | null> {
  try {
    const problem = (await response.json()) as { code?: unknown };
    return typeof problem.code === "string" ? problem.code : null;
  } catch {
    return null;
  }
}

/**
 * POST /v1/jobs — runs one job and answers with the runner's own response. Paid: it spends from the
 * allocation behind the builder key, so it is only ever called with the signed-in user's key.
 */
export async function runJobLive<T>(config: EngineConfig, body: JobRequestBody): Promise<T> {
  if (!config.token) throw new EngineError(401, "A job needs a builder key.");
  const response = await fetch(new URL("/v1/jobs", config.url), {
    method: "POST",
    headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout((body.timeout_s + 5) * 1000),
  });
  if (!response.ok) {
    throw new EngineError(response.status, `Engine answered ${response.status} for POST /v1/jobs (${body.app})`);
  }
  return (await response.json()) as T;
}

export interface ChatRequest {
  /** The language app to run, as discovery names it. */
  app: string;
  /** The model as its runner names it, which `openai.chat.v1` requires. Null when the runner names none, or several. */
  model: string | null;
  messages: ReadonlyArray<{ role: "system" | "user" | "assistant"; content: string }>;
  max_tokens: number;
  operation_ref: string;
}

interface ChatCompletion {
  choices?: Array<{ message?: { content?: string | null } }>;
}

/** One answer from a language app, through its OpenAI-style chat endpoint. Paid, like any job. */
export async function chatLive(config: EngineConfig, request: ChatRequest): Promise<string> {
  // PymtHouse's OpenAI gateway maps the low profile to the advertised Qwen offering
  // and settles the job against this user's router token.
  if (new URL(config.url).origin === "https://router.pymthouse.com" && request.app === "blueclaw/chat/qwen4-35b-a3b") {
    if (!config.token) throw new EngineError(401, "Sign in to run a chat job");
    const response = await fetch(new URL("/v1/chat/completions", config.url), {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(60000),
      headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "Qwen4-35B-A3B-low", messages: request.messages, max_tokens: request.max_tokens, stream: false }),
    });
    if (!response.ok) throw new EngineError(response.status, "The PymtHouse chat job failed", await problemCode(response));
    const answer: ChatCompletion = await response.json();
    return answer.choices?.[0]?.message?.content ?? "";
  }
  const completion = await runJobLive<ChatCompletion>(config, {
    app: request.app,
    path: "/v1/chat/completions",
    method: "POST",
    payload: {
      ...(request.model ? { model: request.model } : {}),
      messages: request.messages,
      max_tokens: request.max_tokens,
      temperature: 0.3,
      stream: false,
      // The decision is wanted, not the reasoning: thinking aloud spends the answer's tokens.
      chat_template_kwargs: { enable_thinking: false },
    },
    timeout_s: 60,
    max_attempts: 2,
    operation_ref: request.operation_ref,
  });
  return completion.choices?.[0]?.message?.content ?? "";
}

/** GET /v1/offerings — public, no credential needed. */
export function listOfferingsLive(config: EngineConfig): Promise<Offering[]> {
  return get<Offering[]>(config, "/v1/offerings");
}

/** The engine's own name for a refusal, from an error's body. */
export function codeOf(body: unknown): string | null {
  return typeof body === "object" && body !== null && "code" in body && typeof body.code === "string" ? body.code : null;
}

/** Why a job ended without a result, as the engine records it. */
export interface EngineFailure {
  kind: string;
  message: string;
  reason?: string | null;
  payment_sent?: boolean;
}

/** The part of the engine's `Job` a generation is followed by. */
export interface AsyncJob {
  id: string;
  state: "queued" | "running" | "succeeded" | "failed" | "uncertain";
  /** The runner calls it made, in order. A job that failed over may have paid one before the last. */
  attempts: Array<{ payment_sent?: boolean }>;
  failure: EngineFailure | null;
  result: { storage: "inline" | "stored"; expires_at?: string | null } | null;
  created_at: string;
  started_at?: string | null;
  completed_at: string | null;
}

/** `GET /v1/jobs/{id}/cost`. Final once the status is `observed` or `corrected`; `none` cost nothing. */
export interface JobCost {
  /** Present on a list of costs (`/v1/costs/projections`); the single-job read names it in its path. */
  job_id?: string;
  status: "none" | "pending" | "observed" | "corrected";
  /** What every attempt took from the allocation. */
  fees: { fee_usd: string | null };
  /** The part of it that delivered something. Zero for a job that failed. */
  billable?: { fee_usd: string | null };
}

export type AsyncJobBody = Omit<JobRequestBody, "payload"> & { mode: "async" } & (
  | { payload: Record<string, unknown> }
  | { raw_body: string; content_type: "application/json" }
);

/** The most of a stored result that is read: the engine's own limit on one, with room for an operator who raised it. */
const RESULT_MAX_BYTES = 32 * 1024 * 1024;

async function ask(config: EngineConfig, method: "GET" | "POST", path: string, body?: unknown, timeoutMs = 10_000): Promise<Response> {
  if (!config.token) throw new EngineError(401, "A job needs a builder key.");
  const response = await fetch(new URL(path, config.url), {
    method,
    headers: { Authorization: `Bearer ${config.token}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    const code = codeOf(await response.json().catch(() => null));
    // The engine says when to come back only when it is full and has kept nothing. Any other 503 may not be its own.
    throw new EngineError(response.status, `Engine answered ${response.status} for ${method} ${path}`, code ?? (response.status === 503 && response.headers.has("retry-after") ? "busy" : null));
  }
  return response;
}

/**
 * POST /v1/jobs, `mode: "async"`. Queues a job and answers at once. Sent again with the same `operation_ref`
 * and body, it answers with the job it already made, so a lost answer is recovered by asking again.
 */
export async function submitJob(config: EngineConfig, body: AsyncJobBody): Promise<AsyncJob> {
  return (await (await ask(config, "POST", "/v1/jobs", body)).json()) as AsyncJob;
}

/** GET /v1/jobs/{id} */
export async function readJob(config: EngineConfig, id: string): Promise<AsyncJob> {
  return (await (await ask(config, "GET", `/v1/jobs/${encodeURIComponent(id)}`)).json()) as AsyncJob;
}

/** POST /v1/jobs/{id}/cancel. 409 `job_not_queued` once a worker has it. */
export async function cancelJob(config: EngineConfig, id: string): Promise<AsyncJob> {
  return (await (await ask(config, "POST", `/v1/jobs/${encodeURIComponent(id)}/cancel`)).json()) as AsyncJob;
}

/** GET /v1/jobs/{id}/cost */
export async function readJobCost(config: EngineConfig, id: string): Promise<JobCost> {
  return (await (await ask(config, "GET", `/v1/jobs/${encodeURIComponent(id)}/cost`)).json()) as JobCost;
}

/** GET /v1/jobs/{id}/result: the runner's answer, as the engine stored it. Only the job's owner may read it. */
export async function readJobResult(config: EngineConfig, id: string): Promise<Uint8Array> {
  const response = await ask(config, "GET", `/v1/jobs/${encodeURIComponent(id)}/result`, undefined, 60_000);
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += part.byteLength;
    if (size > RESULT_MAX_BYTES) throw new EngineError(502, "The stored result is larger than this instance reads.", "result_too_large");
    parts.push(part);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.byteLength;
  }
  return bytes;
}

/** GET /v1/allowance: the caller's own allocation, read with their own key. Null when they have none. */
export async function readAllowance(config: EngineConfig): Promise<Allowance | null> {
  try {
    return (await (await ask(config, "GET", "/v1/allowance")).json()) as Allowance;
  } catch (cause) {
    if (cause instanceof EngineError && cause.status === 404) return null;
    throw cause;
  }
}

/** One of the caller's jobs as `GET /v1/jobs` lists it: the fields a usage list needs. */
export interface ListedJob {
  id: string;
  app: string;
  state: "queued" | "running" | "succeeded" | "failed" | "uncertain";
  created_at: string;
}

/** GET /v1/jobs: the caller's own jobs, newest first. */
export async function listJobsLive(config: EngineConfig, limit = 25): Promise<ListedJob[]> {
  return (await (await ask(config, "GET", `/v1/jobs?limit=${limit}`)).json()) as ListedJob[];
}

/** GET /v1/costs/projections: the costs of the caller's most recent jobs (at most 25). */
export async function readCostProjections(config: EngineConfig, limit = 25): Promise<JobCost[]> {
  return (await (await ask(config, "GET", `/v1/costs/projections?limit=${Math.min(25, limit)}`)).json()) as JobCost[];
}

/** A cost class's total: the USD part is null when a fee has no USD price yet. */
export interface ClassFees {
  fee_usd: string | null;
  row_count: number;
}

/** GET /v1/costs/summary: the caller's costs over the engine's default window (the last 30 days), by class and by app. */
export interface CostSummaryLive {
  start: string;
  end: string;
  by_class: Partial<Record<"delivered" | "failed_after_payment" | "uncertain" | "pending", ClassFees>>;
  jobs_with_cost: number;
  jobs_pending: number;
  by_app: Record<string, Partial<Record<"delivered" | "failed_after_payment" | "uncertain" | "pending", ClassFees>>>;
}

export async function readCostSummary(config: EngineConfig): Promise<CostSummaryLive> {
  return (await (await ask(config, "GET", "/v1/costs/summary")).json()) as CostSummaryLive;
}
