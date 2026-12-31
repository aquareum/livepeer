import { EngineError, NotAllowed, NotAvailable, NotForThisKey, NotOffered, UnsupportedByProvider } from "@livepeer/api-client";

import { ApiError } from "./operations";

/** Why an operation didn't happen, as a caller is told it over REST and over MCP. */
export interface Failure {
  status: number;
  message: string;
  /** Stable, so a caller can act on it. */
  code?: string;
}

/** Refusals that say for certain nothing started, so a library that sends the same request again by itself is safe to. */
export const SAFE_TO_REPEAT: ReadonlySet<string> = new Set(["busy", "not_available", "too_many_in_progress", "rate_limited"]);

/** The seconds left of the minute requests are counted in. */
export const secondsToNextMinute = (): number => 60 - (Math.floor(Date.now() / 1000) % 60);

export function failureOf(cause: unknown): Failure {
  if (cause instanceof ApiError) return { status: cause.status, message: cause.message, ...(cause.code ? { code: cause.code } : {}) };
  if (cause instanceof NotAllowed) return { status: 403, message: cause.message, code: "role" };
  if (cause instanceof NotForThisKey) return { status: 403, message: cause.message, code: "key_model_refused" };
  if (cause instanceof NotOffered) return { status: 403, message: cause.message, code: "not_offered" };
  if (cause instanceof NotAvailable) return { status: 503, message: cause.message, code: "not_available" };
  if (cause instanceof UnsupportedByProvider) return { status: 501, message: cause.message };
  if (cause instanceof EngineError) return { status: cause.status === 401 || cause.status === 403 ? 502 : cause.status, message: "The engine refused or failed this request.", code: "engine_error" };
  return { status: 500, message: cause instanceof Error ? cause.message : "The request failed." };
}

/** What an operation needs and wasn't given. An empty value counts as not given, unless its schema says `minLength: 0`: the operation then decides. */
export function missingFrom(schema: Record<string, unknown>, input: Record<string, unknown>): ApiError | null {
  const { required = [], properties = {} } = schema as { required?: string[]; properties?: Record<string, { minLength?: number }> };
  const missing = required.filter((key) => input[key] === undefined || (input[key] === "" && properties[key]?.minLength !== 0));
  return missing.length > 0 ? new ApiError(400, `Missing: ${missing.join(", ")}`, "missing_input") : null;
}
