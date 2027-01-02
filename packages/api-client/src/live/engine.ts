import { listedOnce } from "../generation/sizes";
import { recent } from "../recent";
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
  /** The job the refusal is about, where the engine names one. */
  readonly jobId: string | null;

  constructor(status: number, message: string, code: string | null = null, jobId: string | null = null) {
    super(message);
    this.name = "EngineError";
    this.status = status;
    this.code = code;
    this.jobId = jobId;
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
 * allocation behind the builder key, so it is only ever called with the signed-in user's key. `started` is told
 * which job it was, where the engine says.
 */
export async function runJobLive<T>(config: EngineConfig, body: JobRequestBody, started?: (jobId: string) => Promise<void>): Promise<T> {
  if (!config.token) throw new EngineError(401, "A job needs a builder key.");
  const response = await fetch(new URL("/v1/jobs", config.url), {
    method: "POST",
    headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout((body.timeout_s + 5) * 1000),
  });
  const jobId = response.headers.get("livepeer-job-id");
  if (jobId) await started?.(jobId);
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
export async function chatLive(config: EngineConfig, request: ChatRequest, started?: (jobId: string) => Promise<void>): Promise<string> {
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
  }, started);
  return completion.choices?.[0]?.message?.content ?? "";
}

/** GET /v1/offerings — public, no credential needed. Exactly as the network names them, for sending a job. */
export function networkOfferingsLive(config: EngineConfig): Promise<Offering[]> {
  return get<Offering[]>(config, "/v1/offerings");
}

/** The offerings as this instance shows them: a hosted model the network lists by size is listed once. */
export async function listOfferingsLive(config: EngineConfig): Promise<Offering[]> {
  return listedOnce(await networkOfferingsLive(config));
}

const recentOfferings = recent<Offering[]>({ freshMs: 10_000, keptMs: 5 * 60_000 });

/**
 * The same, for showing what is on offer: one page asks for it several times over, and the network's list changes
 * slowly. Deciding whether a job can run reads it anew with `listOfferingsLive`.
 */
export function shownOfferingsLive(config: EngineConfig): Promise<Offering[]> {
  return recentOfferings(config.url, () => listOfferingsLive(config));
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
  /** What it ran. */
  app?: string;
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
  status: "none" | "pending" | "observed" | "corrected";
  /** What every attempt took from the allocation. */
  fees: { fee_usd: string | null };
  /** The part of it that delivered something. Zero for a job that failed. */
  billable?: { fee_usd: string | null };
}

export interface AsyncJobBody extends JobRequestBody {
  mode: "async";
}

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
    throw new EngineError(response.status, `Engine answered ${response.status} for ${method} ${path}`, code ?? (response.status === 503 && response.headers.has("retry-after") ? "busy" : null), response.headers.get("livepeer-job-id"));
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

/** What `POST /v1/sessions` takes: one paid hold on a runner that is then asked through the engine. */
export interface SessionBody {
  app: string;
  /** The retry key, as a job's is: a repeat answers with the session it already opened. */
  operation_ref: string;
  /** When the engine ends the session, whatever is happening in it. */
  max_duration_s: number;
  /** How long the engine keeps it with nothing asked, where nothing else holds it. */
  idle_timeout_s: number;
  /** What the engine itself asks for every few seconds, so the orchestrator doesn't let the session go. */
  keepalive_path: string;
}

/** The part of the engine's `Session` a generation is followed by. Its id is its job's. */
export interface EngineSession {
  id: string;
  state: "opening" | "open" | "closed" | "failed";
}

/** Opening one reserves a runner and pays it, on another operator if the first refuses. */
const OPEN_SESSION_MS = 45_000;

/**
 * POST /v1/sessions. Paid. Answers with the job that holds the session, whether or not the session opened:
 * the job says which, and whether anyone was paid. `replayed` is true when the reference had already named
 * one. Throws when the engine started nothing, or when its answer was lost.
 */
export async function openSession(config: EngineConfig, body: SessionBody): Promise<{ job_id: string; replayed: boolean }> {
  try {
    const response = await ask(config, "POST", "/v1/sessions", body, OPEN_SESSION_MS);
    return { job_id: ((await response.json()) as EngineSession).id, replayed: response.headers.get("idempotent-replayed") === "true" };
  } catch (cause) {
    if (cause instanceof EngineError && cause.jobId && cause.code === "job_failed") return { job_id: cause.jobId, replayed: false };
    if (cause instanceof EngineError && cause.jobId && (cause.code === "operation_in_progress" || cause.code === "operation_exists")) return { job_id: cause.jobId, replayed: true };
    throw cause;
  }
}

/** GET /v1/sessions/{id} */
export async function readSession(config: EngineConfig, id: string): Promise<EngineSession> {
  return (await (await ask(config, "GET", `/v1/sessions/${encodeURIComponent(id)}`)).json()) as EngineSession;
}

/** POST /v1/sessions/{id}/close. Closing one that has ended changes nothing. */
export async function closeSession(config: EngineConfig, id: string): Promise<void> {
  await ask(config, "POST", `/v1/sessions/${encodeURIComponent(id)}/close`, undefined, 20_000);
}

/**
 * One request to a session's app, through the engine. The app's own answer comes back whatever its status,
 * and so does the engine's when it couldn't pass the request on: 404 for a session that isn't open, 502 for
 * an app it couldn't reach.
 */
export async function callSession(config: EngineConfig, id: string, method: "GET" | "POST", path: string, headers: Record<string, string>, body?: unknown): Promise<Response> {
  if (!config.token) throw new EngineError(401, "A session needs a builder key.");
  return fetch(new URL(`/v1/sessions/${encodeURIComponent(id)}/app${path}`, config.url), {
    method,
    headers: { ...headers, Authorization: `Bearer ${config.token}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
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
