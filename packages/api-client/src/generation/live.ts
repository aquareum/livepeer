import { EngineError, cancelJob, readAllowance, readJob, readJobCost, readJobResult, submitJob, type AsyncJob, type AsyncJobBody, type EngineConfig } from "../live/engine";
import type { MediaStore } from "../media";
import type { MarkupRule } from "../provider/types";
import type { Generation, GenerationFailure, GenerationFailureCode, GenerationFilter, GenerationInput, GenerationRequest, MediaItem, Offering, Quote } from "../types";
import { GenerationRefused, NotAvailable, OPEN_GENERATIONS_LIMIT } from "./refusals";
import { UnreadableAnswer, WIRE_PROFILES, type AppProfile } from "./profiles";
import type { GenerationAccount, GenerationRecord, GenerationStore } from "./store";

/** A job is asked about at most this often, whoever is reading it: what the engine asks for. */
const ASK_EVERY_MS = 1000;
/** How long one request has a result to itself while it copies it. */
const COLLECT_MS = 90_000;
/** How long a submit whose answer was lost is sent again before it is given up. */
const SUBMIT_FOR_MS = 60 * 60_000;
/** How many generations are listed. */
const LIST = 100;

export interface LiveGenerationsOptions {
  /** The engine, as the person: their own key. */
  engine: EngineConfig;
  account: GenerationAccount;
  store: GenerationStore;
  media: Pick<MediaStore, "keepMade">;
  /** How an app's runners are spoken to. Null when this instance doesn't know. */
  profileFor: (app: string) => Promise<AppProfile | null>;
  offerings: () => Promise<Offering[]>;
  pricing: MarkupRule;
  artworkFor: (prompt: string) => MediaItem["artwork"];
  now?: () => number;
}

/** Generations that are real jobs: each is the person's own, paid from their allocation, and copied into their library. */
export interface LiveGenerations {
  create(request: GenerationRequest, inputs: GenerationInput[]): Promise<Generation>;
  get(id: string): Promise<Generation | null>;
  list(filter?: GenerationFilter): Promise<Generation[]>;
  cancel(id: string): Promise<Generation | null>;
  quote(request: GenerationRequest): Promise<Quote>;
}

const token = (): string => globalThis.crypto.randomUUID().replace(/-/g, "");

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

const UNCHARGED = "Nothing was charged.";
const MAYBE = "You may have been charged.";
/** What is said about the money: nothing left the balance, this many credits did, or nobody can say yet. */
const money = (charged: number | null): string => (charged === null ? MAYBE : charged === 0 ? UNCHARGED : charged === 1 ? "1 credit was charged." : `${charged} credits were charged.`);

/** `charged` is null until the engine has settled what it cost. */
function words(code: GenerationFailureCode, charged: number | null): GenerationFailure {
  const cost = money(charged);
  const said: Record<GenerationFailureCode, string> = {
    cancelled: `Cancelled. ${UNCHARGED}`,
    no_capacity: `Nobody could take this in time. ${cost}`,
    not_available: `This isn’t available right now. ${cost}`,
    insufficient_credits: `There weren’t enough credits for this. ${cost}`,
    account_paused: `Your account can’t run this right now. ${cost}`,
    failed: `It didn’t work. ${cost}`,
    result_too_large: `The result was too large to keep. ${cost}`,
    result_lost: `The result was lost. ${cost}`,
    outcome_unknown: `We couldn’t confirm what happened. ${cost}`,
  };
  return { code, message: said[code] };
}

/** An answer that can't have started anything, as opposed to one that was lost on the way. */
const refusedOutright = (cause: unknown): cause is EngineError => cause instanceof EngineError && cause.status >= 400 && cause.status < 500 && cause.status !== 408 && cause.status !== 429;

export function createLiveGenerations(options: LiveGenerationsOptions): LiveGenerations {
  const { engine, account, store, pricing } = options;
  const now = options.now ?? Date.now;
  const stamp = (at = now()): string => new Date(at).toISOString();
  let read: Promise<Offering[]> | null = null;
  const offering = async (app: string): Promise<Offering | undefined> => (await (read ??= options.offerings())).find((entry) => entry.app === app);

  /** What leaves the balance: the engine debits the wholesale price, so that is what is quoted (G5). */
  const credits = (usd: number): number => Math.max(0, Math.ceil(usd * pricing.creditsPerUsd - 1e-9));
  /** What a job took, to the nearest credit. A fee is turned into dollars as it is paid, so a fixed $0.02 ends as $0.02002. */
  const took = (usd: number): number => (usd > 0 ? Math.max(1, Math.round(usd * pricing.creditsPerUsd)) : 0);
  const price = async (app: string): Promise<{ credits: number; approximate: boolean } | null> => {
    const rate = (await offering(app))?.rate_high;
    const usd = Number(rate?.price_usd ?? Number.NaN);
    if (!rate || !Number.isFinite(usd)) return null;
    if (rate.unit === "fixed") return { credits: credits(usd), approximate: false };
    if (rate.unit !== "seconds") return null;
    const typical = await store.typicalMs(app);
    const profile = typical === null ? await options.profileFor(app) : null;
    const seconds = typical === null ? (profile?.profile.timeoutSeconds ?? 0) : typical / 1000;
    return { credits: credits(usd * seconds), approximate: true };
  };
  /** The person's balance in credits and whether it can be spent. Null when they have no allocation. */
  const balance = async (): Promise<{ credits: number; active: boolean } | null> => {
    const allowance = await readAllowance(engine);
    return allowance ? { credits: Math.max(0, Math.floor(Number(allowance.available?.amount ?? 0) * pricing.creditsPerUsd + 1e-9)), active: allowance.status !== "paused" && allowance.status !== "revoked" } : null;
  };

  const owns = (record: GenerationRecord): boolean => (account.workspaceId ? record.workspace_id === account.workspaceId : record.workspace_id === null && record.user_id === account.userId);
  const ended = (record: GenerationRecord): boolean => record.state === "succeeded" || record.state === "failed";

  const fail = (record: GenerationRecord, code: GenerationFailureCode, paid: boolean): Promise<GenerationRecord | null> => store.change(record.id, { state: "failed", failure_code: code, paid, ended_at: stamp(), collecting_until: null });

  /** Copies a finished job's result into the library. Only one caller at a time, and safe to try again. */
  const collect = async (record: GenerationRecord, job: AsyncJob): Promise<GenerationRecord | null> => {
    const at = now();
    if (!(await store.claim(record.id, new Date(at), new Date(at + COLLECT_MS)))) return store.get(record.id);
    const letGo = () => store.change(record.id, { collecting_until: null });
    try {
      // Read with the profile it was sent with: a runner that has since changed its mind doesn't change this answer.
      const reader = WIRE_PROFILES.find((entry) => entry.id === record.profile);
      if (!reader || (record.request.kind !== "image" && record.request.kind !== "video")) return await fail(record, "result_lost", true);
      const made = reader.read(await readJobResult(engine, job.id));
      const kept = await options.media.keepMade(
        { userId: record.user_id, workspaceId: record.workspace_id },
        { generationId: record.id, kind: record.request.kind, app: record.app, prompt: record.request.prompt, aspect: record.request.aspect, bytes: made.bytes, contentType: made.contentType },
      );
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

  /** Asks the engine where a job is and records it. An engine that doesn't answer changes nothing. */
  const refresh = async (record: GenerationRecord): Promise<GenerationRecord> => {
    // A job is its own person's to read, so another member of the workspace sees what was last recorded.
    if (ended(record) || record.user_id !== account.userId) return record;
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

  const view = async (record: GenerationRecord, withCost: boolean): Promise<Generation> => {
    const [quoted, typical] = await Promise.all([price(record.app).catch(() => null), ended(record) ? null : store.typicalMs(record.app).catch(() => null)]);
    let charged = { credits: record.state === "failed" && !record.paid ? 0 : (quoted?.credits ?? 0), final: record.state === "failed" && !record.paid };
    if (withCost && ended(record) && record.paid && record.job_id && record.user_id === account.userId) {
      const cost = await readJobCost(engine, record.job_id).catch(() => null);
      const usd = Number(cost?.fees.fee_usd ?? Number.NaN);
      if (cost && cost.status !== "pending" && Number.isFinite(usd)) charged = { credits: took(usd), final: true };
    }
    return {
      id: record.id,
      state: record.state,
      progress: null,
      typical_seconds: typical === null ? null : Math.max(1, Math.round(typical / 1000)),
      request: record.request,
      inputs: record.inputs,
      credits_charged: charged.credits,
      credits_final: charged.final,
      failure: record.failure_code ? words(record.failure_code, charged.final ? charged.credits : null) : null,
      media_id: record.media_id,
      image: record.media_id && record.request.kind === "image" ? `/api/media/${record.media_id}` : null,
      created_at: record.created_at,
      artwork: options.artworkFor(record.request.prompt),
    };
  };

  /** Stores a new one if there is room. What has ended since anyone last asked takes up no room, so a full list is asked about first. */
  const place = async (record: GenerationRecord): Promise<boolean> => {
    if (await store.insert(record, OPEN_GENERATIONS_LIMIT)) return true;
    const open = await store.list(account, { open: true, limit: LIST });
    const fresh = await Promise.all(open.map(refresh));
    return fresh.some(ended) && store.insert(record, OPEN_GENERATIONS_LIMIT);
  };

  const find = async (id: string): Promise<GenerationRecord | null> => {
    const record = await store.get(id);
    return record && owns(record) ? record : null;
  };

  return {
    async create(request, inputs) {
      const [profile, quoted] = await Promise.all([options.profileFor(request.app), price(request.app)]);
      if (!(await offering(request.app))) throw new NotAvailable(request.app);
      if (!profile || profile.profile.kind !== request.kind || inputs.length > 0) throw new NotAvailable(request.app, "That can’t be made here yet.");
      if (!quoted) throw new NotAvailable(request.app, "Nobody is saying what this costs right now, so nothing was started.");
      const held = await balance();
      if (held && !held.active) throw new GenerationRefused("account_paused", "Your account is paused, so nothing was started.");
      if (!held || held.credits < quoted.credits) throw new GenerationRefused("insufficient_credits", `This costs ${quoted.credits} credits and the balance doesn't cover it. Nothing was started.`);

      const id = `gen_${token()}`;
      const submission: AsyncJobBody = { app: request.app, path: profile.profile.path, method: "POST", mode: "async", payload: profile.profile.payload(request, profile.model), timeout_s: profile.profile.timeoutSeconds, max_attempts: 2, operation_ref: id };
      const record: GenerationRecord = { id, user_id: account.userId, workspace_id: account.workspaceId, app: request.app, job_id: null, submission, profile: profile.profile.id, request, inputs, state: "queued", failure_code: null, paid: false, media_id: null, result_expires_at: null, checked_at: stamp(), collecting_until: null, created_at: stamp(), started_at: null, ended_at: null };
      if (!(await place(record))) {
        throw new GenerationRefused("too_many_in_progress", `${OPEN_GENERATIONS_LIMIT} things are being made already. Wait for one to finish, or cancel one that is still waiting.`);
      }
      try {
        const job = await submitJob(engine, submission);
        return await view((await store.change(id, { job_id: job.id, state: job.state === "running" ? "running" : "queued" })) ?? record, false);
      } catch (cause) {
        if (cause instanceof EngineError && cause.code === "busy") {
          await store.delete(id);
          throw new GenerationRefused("busy", "Busy right now. Try again in a moment. Nothing was started.");
        }
        if (refusedOutright(cause)) {
          await store.delete(id);
          if (cause.status === 402) throw new GenerationRefused("insufficient_credits", "The balance doesn't cover this. Nothing was started.");
          throw cause;
        }
        // The answer was lost, and the job may be there. The next read sends the same request again, which the
        // engine answers with the job it made, so it is never made twice.
        return view(record, false);
      }
    },

    async get(id) {
      const record = await find(id);
      return record ? view(await refresh(record), true) : null;
    },

    async list(filter = {}) {
      const records = await store.list(account, { ...(filter.open ? { open: true } : {}), limit: LIST });
      const fresh = await Promise.all(records.map(refresh));
      return Promise.all(fresh.filter((record) => !filter.open || !ended(record)).map((record) => view(record, false)));
    },

    async cancel(id) {
      const record = await find(id);
      if (!record) return null;
      if (record.failure_code === "cancelled") return view(record, false);
      const started = new GenerationRefused("already_started", "It's already being made, so it can't be stopped now.");
      if (ended(record)) throw started;
      if (record.user_id !== account.userId) throw new GenerationRefused("not_yours", "Only the person who started this can cancel it.");
      const jobId = record.job_id ?? (await submitJob(engine, record.submission)).id;
      try {
        const job = await cancelJob(engine, jobId);
        await store.change(id, { job_id: job.id });
        return view((await fail(record, "cancelled", false)) ?? record, false);
      } catch (cause) {
        if (cause instanceof EngineError && cause.status === 409) throw started;
        throw cause;
      }
    },

    async quote(request) {
      const quoted = await price(request.app);
      if (!quoted) throw new NotAvailable(request.app, "Nobody is saying what this costs right now.");
      const held = await balance().catch(() => null);
      return { ...quoted, affordable: held !== null && held.active && held.credits >= quoted.credits };
    },
  };
}
