import { EngineError, readJob, readJobResult, submitJob, type AsyncJob, type EngineConfig } from "../live/engine";
import type { MediaStore } from "../media";
import type { GenerationFailureCode } from "../types";
import { UnreadableAnswer, type MadeFile } from "./profiles";
import { askSession, profileById, sessionRequest } from "./session";
import type { GenerationRecord, GenerationStore } from "./store";

/** A job is asked about at most this often, whoever is reading it: what the engine asks for. */
const ASK_EVERY_MS = 1000;
/** How long one request has a result to itself while it copies it. */
const COLLECT_MS = 90_000;
/** How long a submit whose answer was lost is sent again before it is given up. */
const SUBMIT_FOR_MS = 60 * 60_000;
/** How long a session's model has to make something before nobody can say what became of it. */
const SESSION_FOR_MS = 30 * 60_000;

/** Why the engine says a job ended, as a tile says it. */
export function failureOf(job: Pick<AsyncJob, "state" | "failure">): GenerationFailureCode {
  if (job.state === "uncertain") return "outcome_unknown";
  const { kind, reason } = job.failure ?? { kind: "", reason: null };
  if (reason === "cancelled") return "cancelled";
  if (kind === "no_capacity") return "no_capacity";
  if (kind === "no_offering") return "not_available";
  if (kind === "not_provisioned" || reason === "allowance_exhausted") return "insufficient_credits";
  if (reason === "not_authorized") return "account_paused";
  if (kind === "payment_unknown") return "outcome_unknown";
  if (kind === "result_not_stored") return "result_too_large";
  return "failed";
}

/** An answer that can't have started anything, as opposed to one that was lost on the way. */
export const refusedOutright = (cause: unknown): cause is EngineError => cause instanceof EngineError && cause.status >= 400 && cause.status < 500 && cause.status !== 408 && cause.status !== 429;

export const ended = (record: GenerationRecord): boolean => record.state === "succeeded" || record.state === "failed";

export interface FollowerOptions {
  /** The engine, as the person whose jobs these are. */
  engine: EngineConfig;
  store: GenerationStore;
  media: Pick<MediaStore, "keepMade">;
  now: () => number;
}

/** Follows one person's jobs with their own key: where each has got to, and into their library with what it made. */
export interface Follower {
  follow(record: GenerationRecord): Promise<GenerationRecord>;
  fail(record: GenerationRecord, code: GenerationFailureCode, paid: boolean): Promise<GenerationRecord | null>;
}

export function createFollower({ engine, store, media, now }: FollowerOptions): Follower {
  const stamp = (at = now()): string => new Date(at).toISOString();

  // One that was paid for and made nothing has its cost looked at next. When nobody can say how it ended, that is the operator's to decide (G7).
  const fail = (record: GenerationRecord, code: GenerationFailureCode, paid: boolean): Promise<GenerationRecord | null> =>
    store.change(record.id, { state: "failed", failure_code: code, paid, ended_at: stamp(), collecting_until: null, settle_at: paid && code !== "outcome_unknown" ? stamp() : null });

  /** Copies a finished job's result into the library. Only one caller at a time, and safe to try again. */
  const collect = async (record: GenerationRecord, job: AsyncJob): Promise<GenerationRecord | null> => {
    const at = now();
    if (!(await store.claim(record.id, new Date(at), new Date(at + COLLECT_MS)))) return store.get(record.id);
    const letGo = () => store.change(record.id, { collecting_until: null });
    try {
      // Read with the profile it was sent with: a runner that has since changed its mind doesn't change this answer.
      const reader = profileById(record.profile);
      if (!reader || (record.request.kind !== "image" && record.request.kind !== "video")) return await fail(record, "result_lost", true);
      const answer = await readJobResult(engine, job.id);
      let made: MadeFile;
      if (reader.session) {
        // The job only opened a session. Its model is asked on the session's own address, on every read until it has made something.
        const body = sessionRequest(record.app, record.request);
        if (!body) return await fail(record, "result_lost", true);
        const step = await askSession(answer, body, record.request.kind);
        if (step.state === "failed") return await fail(record, "failed", true);
        if (step.state === "making") return job.completed_at && at - Date.parse(job.completed_at) > SESSION_FOR_MS ? await fail(record, "outcome_unknown", true) : await letGo();
        made = step.file;
      } else {
        made = reader.read(answer);
      }
      const kept = await media.keepMade(
        { userId: record.user_id, workspaceId: record.workspace_id },
        { generationId: record.id, kind: record.request.kind, app: record.app, prompt: record.request.prompt, aspect: record.request.aspect, bytes: made.bytes, contentType: made.contentType },
      );
      return await store.change(record.id, { state: "succeeded", media_id: kept.id, paid: true, started_at: job.started_at ?? record.started_at, ended_at: reader.session ? stamp() : (job.completed_at ?? stamp()), collecting_until: null });
    } catch (cause) {
      if (cause instanceof UnreadableAnswer) return fail(record, "result_lost", true);
      if (cause instanceof EngineError && (cause.status === 404 || cause.status === 410)) return fail(record, "result_lost", true);
      if (cause instanceof EngineError && cause.code === "result_too_large") return fail(record, "result_too_large", true);
      // The engine or storage didn't answer. The engine keeps its copy for days, so the next read tries again.
      const gone = job.result?.expires_at ? Date.parse(job.result.expires_at) < now() : false;
      return gone ? fail(record, "result_lost", true) : letGo();
    }
  };

  /** Asks the engine where a job is and records it. An engine that doesn't answer changes nothing. */
  const follow = async (record: GenerationRecord): Promise<GenerationRecord> => {
    if (ended(record)) return record;
    if (record.checked_at !== null && now() - Date.parse(record.checked_at) < ASK_EVERY_MS) return record;
    await store.change(record.id, { checked_at: stamp() });
    let job: AsyncJob;
    try {
      job = record.job_id ? await readJob(engine, record.job_id) : await submitJob(engine, record.submission);
    } catch (cause) {
      if (cause instanceof EngineError && (cause.status === 401 || cause.status === 403)) return record;
      // The engine no longer has the job, or has another under this name: nobody can say how it ended.
      if (record.job_id ? cause instanceof EngineError && cause.status === 404 : cause instanceof EngineError && cause.status === 409) return (await fail(record, "outcome_unknown", true)) ?? record;
      if (!record.job_id && refusedOutright(cause)) return (await fail(record, cause.status === 402 ? "insufficient_credits" : "failed", false)) ?? record;
      if (!record.job_id && now() - Date.parse(record.created_at) > SUBMIT_FOR_MS) return (await fail(record, "outcome_unknown", true)) ?? record;
      return record;
    }
    const about = { job_id: job.id, started_at: job.started_at ?? record.started_at, ...(job.result?.expires_at ? { result_expires_at: job.result.expires_at } : {}) };
    if (job.state === "queued" || job.state === "running") return (await store.change(record.id, { ...about, state: job.state })) ?? record;
    if (job.state === "succeeded") {
      const running = (await store.change(record.id, { ...about, state: "running" })) ?? record;
      return (await collect(running, job)) ?? running;
    }
    const paid = job.state === "uncertain" || (job.failure?.payment_sent ?? false) || job.attempts.some((attempt) => attempt.payment_sent);
    await store.change(record.id, about);
    return (await fail(record, failureOf(job), paid)) ?? record;
  };

  return { follow, fail };
}
