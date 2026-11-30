import type { Offering } from "../types";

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
  messages: ReadonlyArray<{ role: "system" | "user" | "assistant"; content: string }>;
  max_tokens: number;
  operation_ref: string;
}

interface ChatCompletion {
  choices?: Array<{ message?: { content?: string | null } }>;
}

/** One answer from a language app, through its OpenAI-style chat endpoint. Paid, like any job. */
export async function chatLive(config: EngineConfig, request: ChatRequest): Promise<string> {
  const completion = await runJobLive<ChatCompletion>(config, {
    app: request.app,
    path: "/v1/chat/completions",
    method: "POST",
    payload: {
      // No `model`: an app serves one, and the reference console's chat job names none.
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
