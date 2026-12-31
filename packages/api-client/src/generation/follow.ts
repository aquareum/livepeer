import { EngineError, closeSession, openSession, readJob, readJobResult, readSession, submitJob, type AsyncJob, type EngineConfig } from "../live/engine";
import type { MediaStore } from "../media";
import type { GenerationFailureCode } from "../types";
import { UnreadableAnswer, type MadeFile } from "./profiles";
import { SESSION_FOR_S, askSession, opensSession, profileById, sessionRequest } from "./session";
import { inLine, sentAt, type GenerationRecord, type GenerationStore } from "./store";

/** A job is asked about at most this often, whoever is reading it: what the engine asks for. */
const ASK_EVERY_MS = 1000;
/** How long one request has a result to itself while it copies it. */
const COLLECT_MS = 90_000;
/** The same while it only asks a model. Short, since a server that stops while it asks leaves it behind, and the model lets go in a minute. */
const ASK_MS = 20_000;
/** How long a submit whose answer was lost is sent again before it is given up. */
const SUBMIT_FOR_MS = 60 * 60_000;

/**
 * How long the server moves a new session on by itself, asking about it every second: as long as a session
 * may last, with the copy after it. Its runner lets go of it when nobody asks for about a minute.
 */
const DRIVE_MS = (SESSION_FOR_S + 60) * 1000;
const DRIVE_EVERY_MS = 1000;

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

/** The engine at its own limit, on the sessions it holds for one person or in all. Nothing was started. */
export const engineFull = (cause: unknown): cause is EngineError => cause instanceof EngineError && (cause.code === "busy" || (cause.code === "no_capacity" && cause.jobId === null));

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
  /**
   * Moves a new one on until it ends or `DRIVE_MS` is up. Reads by anyone else at the same time are safe: a
   * job is asked about at most once a second, a session's request sent again changes nothing, and only one
   * caller copies the result.
   */
  drive(id: string): Promise<void>;
  /** Records where a job has got to, and moves on what it holds. */
  apply(record: GenerationRecord, job: AsyncJob): Promise<GenerationRecord>;
  fail(record: GenerationRecord, code: GenerationFailureCode, paid: boolean): Promise<GenerationRecord | null>;
}

export function createFollower({ engine, store, media, now }: FollowerOptions): Follower {
  const stamp = (at = now()): string => new Date(at).toISOString();

  // One that was paid for and made nothing has its cost looked at next. When nobody can say how it ended, that is the operator's to decide (G7).
  const fail = (record: GenerationRecord, code: GenerationFailureCode, paid: boolean): Promise<GenerationRecord | null> =>
    store.change(record.id, { state: "failed", failure_code: code, paid, ended_at: stamp(), collecting_until: null, handed: null, settle_at: paid && code !== "outcome_unknown" ? stamp() : null });

  /** Keeps what was made in the library, under the generation's own name, so keeping it twice is keeping it once. */
  const keep = (record: GenerationRecord, kind: "image" | "video", made: MadeFile) =>
    media.keepMade(
      { userId: record.user_id, workspaceId: record.workspace_id },
      { generationId: record.id, kind, app: record.app, prompt: record.request.prompt, aspect: record.request.aspect, bytes: made.bytes, contentType: made.contentType },
    );

  /**
   * Asks an open session's model, on every read until it has made something, and copies that into the library.
   * Only one caller at a time, though one that takes long to answer may be asked twice. The session is closed last: a reader who finds it closed finds the generation ended.
   */
  const converse = async (record: GenerationRecord, job: AsyncJob): Promise<GenerationRecord | null> => {
    const at = now();
    if (!(await store.claim(record.id, new Date(at), new Date(at + ASK_MS)))) return store.get(record.id);
    const beforeCopy = async (): Promise<void> => void (await store.change(record.id, { collecting_until: stamp(now() + COLLECT_MS) }));
    const end = async (ending: Promise<GenerationRecord | null>): Promise<GenerationRecord | null> => {
      const latest = await ending;
      // One that can't be closed now ends by itself, at the limit it was opened with.
      await closeSession(engine, job.id).catch(() => undefined);
      return latest;
    };
    try {
      const { kind } = record.request;
      const body = sessionRequest(record.app, record.request, record.handed ?? []);
      if (!body || (kind !== "image" && kind !== "video")) return await end(fail(record, "result_lost", true));
      const step = await askSession({ engine, sessionId: job.id, generationId: record.id, body, kind, beforeCopy });
      if (step.state === "failed") return await end(fail(record, "failed", true));
      if (step.state === "making") return await store.change(record.id, { collecting_until: null });
      const kept = await keep(record, kind, step.file);
      return await end(store.change(record.id, { state: "succeeded", media_id: kept.id, paid: true, ended_at: stamp(), collecting_until: null, handed: null }));
    } catch (cause) {
      if (cause instanceof UnreadableAnswer) return end(fail(record, "result_lost", true));
      // The engine, the model's host or storage didn't answer. The session is still open, so the next read tries again.
      return store.change(record.id, { collecting_until: null });
    }
  };

  /** Copies a finished job's result into the library. Only one caller at a time, and safe to try again. */
  const collect = async (record: GenerationRecord, job: AsyncJob): Promise<GenerationRecord | null> => {
    const at = now();
    if (!(await store.claim(record.id, new Date(at), new Date(at + COLLECT_MS)))) return store.get(record.id);
    const letGo = () => store.change(record.id, { collecting_until: null });
    try {
      // Read with the profile it was sent with: a runner that has since changed its mind doesn't change this answer.
      const reader = profileById(record.profile);
      if (!reader || (record.request.kind !== "image" && record.request.kind !== "video")) return await fail(record, "result_lost", true);
      const kept = await keep(record, record.request.kind, reader.read(await readJobResult(engine, job.id)));
      return await store.change(record.id, { state: "succeeded", media_id: kept.id, paid: true, started_at: job.started_at ?? record.started_at, ended_at: job.completed_at ?? stamp(), collecting_until: null });
    } catch (cause) {
      if (cause instanceof UnreadableAnswer) return fail(record, "result_lost", true);
      if (cause instanceof EngineError && (cause.status === 404 || cause.status === 410)) return fail(record, "result_lost", true);
      if (cause instanceof EngineError && cause.code === "result_too_large") return fail(record, "result_too_large", true);
      // The engine or storage didn't answer. The engine keeps its copy for days, so the next read tries again.
      const gone = job.result?.expires_at ? Date.parse(job.result.expires_at) < now() : false;
      return gone ? fail(record, "result_lost", true) : letGo();
    }
  };

  /** Where a session has got to, by the job that holds it. */
  const attend = async (record: GenerationRecord, job: AsyncJob): Promise<GenerationRecord> => {
    if (job.state === "succeeded") {
      // The engine calls it that once the session was open and has ended. Whoever ended it with something made
      // has recorded that first, and whoever is still copying has the claim, so here it ended with nothing.
      const at = now();
      if (!(await store.claim(record.id, new Date(at), new Date(at + COLLECT_MS)))) return (await store.get(record.id)) ?? record;
      return (await fail(record, "failed", true)) ?? record;
    }
    // A session that isn't written yet, or that the engine can't be asked about, is looked at again.
    const session = await readSession(engine, job.id).catch(() => null);
    if (session?.state !== "open") return record;
    const running = (await store.change(record.id, { state: "running" })) ?? record;
    return ended(running) ? running : ((await converse(running, job)) ?? running);
  };

  const apply = async (record: GenerationRecord, job: AsyncJob): Promise<GenerationRecord> => {
    const session = opensSession(record.submission);
    const about = { job_id: job.id, started_at: job.started_at ?? record.started_at ?? (session ? stamp() : null), ...(job.result?.expires_at ? { result_expires_at: job.result.expires_at } : {}) };
    if (session && (job.state === "running" || job.state === "succeeded")) return attend((await store.change(record.id, about)) ?? record, job);
    if (job.state === "queued" || job.state === "running") return (await store.change(record.id, { ...about, state: job.state })) ?? record;
    if (job.state === "succeeded") {
      const running = (await store.change(record.id, { ...about, state: "running" })) ?? record;
      return (await collect(running, job)) ?? running;
    }
    const paid = job.state === "uncertain" || (job.failure?.payment_sent ?? false) || job.attempts.some((attempt) => attempt.payment_sent);
    await store.change(record.id, about);
    return (await fail(record, failureOf(job), paid)) ?? record;
  };

  /** Sends a generation whose answer never came, again: the engine answers with what it already started. */
  const resend = async ({ submission }: GenerationRecord): Promise<AsyncJob> => (opensSession(submission) ? readJob(engine, (await openSession(engine, submission)).job_id) : submitJob(engine, submission));

  /** Asks the engine where a job is and records it. An engine that doesn't answer changes nothing. */
  const follow = async (record: GenerationRecord): Promise<GenerationRecord> => {
    if (ended(record) || inLine(record)) return record;
    if (record.checked_at !== null && now() - Date.parse(record.checked_at) < ASK_EVERY_MS) return record;
    await store.change(record.id, { checked_at: stamp() });
    let job: AsyncJob;
    try {
      job = record.job_id ? await readJob(engine, record.job_id) : await resend(record);
    } catch (cause) {
      if (cause instanceof EngineError && (cause.status === 401 || cause.status === 403)) return record;
      // The engine no longer has the job, or has another under this name: nobody can say how it ended.
      if (record.job_id ? cause instanceof EngineError && cause.status === 404 : cause instanceof EngineError && cause.status === 409) return (await fail(record, "outcome_unknown", true)) ?? record;
      if (!record.job_id && refusedOutright(cause)) return (await fail(record, cause.status === 402 ? "insufficient_credits" : "failed", false)) ?? record;
      if (!record.job_id && now() - Date.parse(sentAt(record)) > SUBMIT_FOR_MS) return (await fail(record, "outcome_unknown", true)) ?? record;
      return record;
    }
    return apply(record, job);
  };

  const drive = async (id: string): Promise<void> => {
    const until = now() + DRIVE_MS;
    while (now() < until) {
      const record = await store.get(id).catch(() => null);
      if (!record || ended(record)) return;
      await follow(record).catch(() => undefined);
      await new Promise<void>((resolve) => setTimeout(resolve, DRIVE_EVERY_MS));
    }
  };

  return { follow, apply, fail, drive };
}
