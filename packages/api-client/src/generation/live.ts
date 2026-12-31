import { secondsCharged } from "@livepeer/config/session-apps";
import { EngineError, cancelJob, openSession, readAllowance, readJob, readJobCost, submitJob, type EngineConfig, type SessionBody } from "../live/engine";
import type { MediaStore } from "../media";
import { amountWords, balanceInCredits, debitedCredits, settledCredits, type MarkupRule } from "../provider/types";
import type { Generation, GenerationFailure, GenerationFailureCode, GenerationFilter, GenerationInput, GenerationRequest, MediaItem, Offering, Quote } from "../types";
import { createFollower, ended, refusedOutright } from "./follow";
import type { AppProfile } from "./profiles";
import { GenerationRefused, NotAvailable, OPEN_GENERATIONS_LIMIT } from "./refusals";
import { mustBeSameRequest, referencedId } from "./reference";
import { SESSION_FOR_S, callable, opensSession, sessionOpening, type HandedInput } from "./session";
import { offeringFor } from "./sizes";
import type { GenerationAccount, GenerationRecord, GenerationStore, Placed } from "./store";

/** How many generations are listed. */
const LIST = 100;
/**
 * How long the server moves a new session on by itself, asking about it every second: as long as a session
 * may last, with the copy after it. Its runner lets go of it when nobody asks for about a minute.
 */
const DRIVE_MS = (SESSION_FOR_S + 60) * 1000;
const DRIVE_EVERY_MS = 1000;

export interface LiveGenerationsOptions {
  /** The engine, as the person: their own key. */
  engine: EngineConfig;
  account: GenerationAccount;
  /** The API key the caller is, when it is one: kept on what it starts. */
  apiKeyId?: string | null;
  /** How many this account may have waiting or being made at once. `OPEN_GENERATIONS_LIMIT` when left out. */
  openLimit?: number;
  /** Whether the app behind the key wants to be told when this ends (`key-notices.ts`). Asked as each one starts. */
  noticeWanted?: () => Promise<boolean>;
  store: GenerationStore;
  media: Pick<MediaStore, "keepMade" | "urlFor">;
  /** The instance's address on the internet, for a file it serves itself. Null when nobody has said what it is. */
  origin?: (() => Promise<string | null>) | undefined;
  /** How an app's runners are spoken to. Null when this instance doesn't know. */
  profileFor: (app: string) => Promise<AppProfile | null>;
  /** What the network offers, under its own names. */
  offerings: () => Promise<Offering[]>;
  pricing: MarkupRule;
  artworkFor: (prompt: string) => MediaItem["artwork"];
  /**
   * Work that goes on after a call has answered. Given, a session is moved on by the server
   * from the moment it opens: the session's time is running and paid for, so its model is asked at once,
   * whether or not anyone is reading.
   */
  background?: (work: Promise<void>) => void;
  now?: () => number;
}

/** Generations that are real jobs: each is the person's own, paid from their allocation, and copied into their library. */
export interface LiveGenerations {
  /** Started once per `operationRef`, when one is given: a repeat answers with the first. */
  /** `seconds` is how long the result will be where the request can't say: as long as the video it changes. */
  create(request: GenerationRequest, inputs: GenerationInput[], operationRef?: string, seconds?: number): Promise<Generation>;
  /** What this account already started under a reference. Null when nothing was, and refused when it was something else. */
  startedAs(operationRef: string, request: GenerationRequest): Promise<Generation | null>;
  get(id: string): Promise<Generation | null>;
  list(filter?: GenerationFilter): Promise<Generation[]>;
  cancel(id: string): Promise<Generation | null>;
  quote(request: GenerationRequest, seconds?: number): Promise<Quote>;
}

const token = (): string => globalThis.crypto.randomUUID().replace(/-/g, "");

const USED_UP = "That operation_ref was already used, for something that has since been deleted. Nothing was started. Use a new one to make it again.";

const UNCHARGED = "Nothing was charged.";
const MAYBE = "You may have been charged.";
/** What is said about the money: nothing left the balance, it was given back, this much did, or nobody can say yet. */
const money = (charged: number | "returned" | null, pricing: MarkupRule): string => (charged === "returned" ? "What it cost was given back." : charged === null ? MAYBE : charged === 0 ? UNCHARGED : `${amountWords(charged, pricing)} ${pricing.inDollars || charged === 1 ? "was" : "were"} charged.`);

/** `charged` is null until the engine has settled what it cost. */
function words(code: GenerationFailureCode, charged: number | "returned" | null, pricing: MarkupRule): GenerationFailure {
  const cost = money(charged, pricing);
  const said: Record<GenerationFailureCode, string> = {
    cancelled: `Cancelled. ${UNCHARGED}`,
    no_capacity: `Nobody could take this in time. ${cost}`,
    not_available: `This isn’t available right now. ${cost}`,
    insufficient_credits: `${pricing.inDollars ? "There wasn’t enough budget" : "There weren’t enough credits"} for this. ${cost}`,
    account_paused: `Your account can’t run this right now. ${cost}`,
    failed: `It didn’t work. ${cost}`,
    result_too_large: `The result was too large to keep. ${cost}`,
    result_lost: `The result was lost. ${cost}`,
    outcome_unknown: `We couldn’t confirm what happened. ${cost}`,
  };
  return { code, message: said[code] };
}

export function createLiveGenerations(options: LiveGenerationsOptions): LiveGenerations {
  const { engine, account, store, pricing } = options;
  const now = options.now ?? Date.now;
  const openLimit = options.openLimit ?? OPEN_GENERATIONS_LIMIT;
  const stamp = (at = now()): string => new Date(at).toISOString();
  let read: Promise<Offering[]> | null = null;
  /** The network's offering a request goes to, which for a model sold by size is the cheapest that covers it. */
  const offering = async ({ app, resolution, duration_seconds: seconds }: Pick<GenerationRequest, "app" | "resolution" | "duration_seconds">): Promise<Offering | undefined> => offeringFor(app, { resolution, seconds }, await (read ??= options.offerings()));

  const sized = (request: GenerationRequest, seconds?: number): GenerationRequest => (seconds === undefined ? request : { ...request, duration_seconds: secondsCharged(request.app, seconds) });

  /** What leaves the balance: the engine debits the wholesale price, so that is what is quoted (G5). */
  const credits = (usd: number): number => debitedCredits(usd, pricing);
  const price = async (app: string, from: Offering | undefined): Promise<{ credits: number; approximate: boolean } | null> => {
    const rate = from?.rate_high;
    const usd = Number(rate?.price_usd ?? Number.NaN);
    if (!rate || !Number.isFinite(usd)) return null;
    if (rate.unit === "fixed") return { credits: credits(usd), approximate: false };
    if (rate.unit !== "seconds") return null;
    const typical = await store.typicalMs(app);
    const profile = typical === null ? await options.profileFor(app) : null;
    const seconds = typical === null ? (profile?.profile.timeoutSeconds ?? 0) : typical / 1000;
    return { credits: credits(usd * seconds), approximate: true };
  };
  /** Why nothing on the network takes a request: nobody offers the model, or not at that length and resolution. */
  const unoffered = async (request: GenerationRequest): Promise<NotAvailable> =>
    (await offering({ app: request.app, resolution: null, duration_seconds: null })) ? new NotAvailable(request.app, "Nobody offers this at that length and resolution right now. A lower resolution or a shorter one may be offered. Nothing was started.") : new NotAvailable(request.app);
  /** The person's balance in credits and whether it can be spent. Null when they have no allocation. */
  const balance = async (): Promise<{ credits: number; active: boolean } | null> => {
    const allowance = await readAllowance(engine);
    return allowance ? { credits: balanceInCredits({ available: allowance.available ?? { amount: "0", currency: "USD" } }, pricing), active: allowance.status !== "paused" && allowance.status !== "revoked" } : null;
  };

  const owns = (record: GenerationRecord): boolean => (account.workspaceId ? record.workspace_id === account.workspaceId : record.workspace_id === null && record.user_id === account.userId);
  const { apply, fail, follow } = createFollower({ engine, store, media: options.media, now });
  /** Asks about one of the person's own. A job is its own person's to read, so another member of the workspace sees what was last recorded. */
  const refresh = async (record: GenerationRecord): Promise<GenerationRecord> => (record.user_id === account.userId ? follow(record) : record);

  /**
   * Moves a new one on until it ends or `DRIVE_MS` is up. Reads by anyone else at the same time are safe: a
   * job is asked about at most once a second, a session's request sent again changes nothing, and only one
   * caller copies the result.
   */
  const drive = async (id: string): Promise<void> => {
    const until = now() + DRIVE_MS;
    while (now() < until) {
      const record = await store.get(id).catch(() => null);
      if (!record || ended(record)) return;
      await follow(record).catch(() => undefined);
      await new Promise<void>((resolve) => setTimeout(resolve, DRIVE_EVERY_MS));
    }
  };
  const driveOn = (id: string): void => options.background?.(drive(id));

  const view = async (record: GenerationRecord, withCost: boolean): Promise<Generation> => {
    const [quoted, typical] = await Promise.all([offering({ ...record.request, app: record.submission.app }).then((from) => price(record.app, from)).catch(() => null), ended(record) ? null : store.typicalMs(record.app).catch(() => null)]);
    const returned = record.given_back_at !== null;
    let charged = returned ? { credits: 0, final: true } : { credits: record.state === "failed" && !record.paid ? 0 : (quoted?.credits ?? 0), final: record.state === "failed" && !record.paid };
    if (withCost && !returned && ended(record) && record.paid && record.job_id && record.user_id === account.userId) {
      const cost = await readJobCost(engine, record.job_id).catch(() => null);
      const usd = Number(cost?.fees.fee_usd ?? Number.NaN);
      if (cost && cost.status !== "pending" && Number.isFinite(usd)) charged = { credits: settledCredits(usd, pricing), final: true };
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
      failure: record.failure_code ? words(record.failure_code, returned ? "returned" : charged.final ? charged.credits : null, pricing) : null,
      media_id: record.media_id,
      image: record.media_id && record.request.kind === "image" ? `/api/media/${record.media_id}` : null,
      video: record.media_id && record.request.kind === "video" ? `/api/media/${record.media_id}` : null,
      created_at: record.created_at,
      artwork: options.artworkFor(record.request.prompt),
    };
  };

  /** Stores a new one if there is room. What has ended since anyone last asked takes up no room, so a full list is asked about first. */
  const place = async (record: GenerationRecord): Promise<Placed> => {
    const placed = await store.insert(record, openLimit);
    if (placed !== "full") return placed;
    const open = await store.list(account, { open: true, limit: LIST });
    const fresh = await Promise.all(open.map(refresh));
    return fresh.some(ended) ? store.insert(record, openLimit) : "full";
  };

  const find = async (id: string): Promise<GenerationRecord | null> => {
    const record = await store.get(id);
    return record && owns(record) ? record : null;
  };

  /**
   * Opens a new one's session and asks its model at once: the engine ends a session nobody has used within
   * ten seconds. One that didn't open is a generation that failed, and says why.
   */
  const openedNow = async (record: GenerationRecord, submission: SessionBody): Promise<Generation> => {
    const opened = await openSession(engine, submission);
    const job = await readJob(engine, opened.job_id).catch(() => null);
    // Made under the same reference before, and what it made has since been deleted here.
    if (opened.replayed && job && job.state !== "running" && (await store.discard(record.id))) throw new GenerationRefused("operation_ref_conflict", USED_UP);
    const held = (await store.change(record.id, { job_id: opened.job_id })) ?? record;
    const latest = job ? await apply(held, job).catch(() => held) : held;
    if (!ended(latest)) driveOn(record.id);
    return view(latest, false);
  };

  /** Answers with one started earlier under the same reference, as it is now. */
  const again = async (record: GenerationRecord, request: GenerationRequest): Promise<Generation> => {
    mustBeSameRequest(record, request);
    return view(await refresh(record), true);
  };

  /** The library file an address on this instance leads to. */
  const fileAt = (address: string): string | null => /^\/api\/media\/([\w-]+)$/.exec(address)?.[1] ?? null;

  /**
   * Addresses a model's host can read a request's inputs from, good for as long as the session may last. A file of
   * the instance's own gets one signed for it alone; any other path is made whole, and a link is handed on as it is.
   */
  const handOver = async (app: string, inputs: ReadonlyArray<GenerationInput>, named: GenerationRequest): Promise<HandedInput[]> =>
    Promise.all(
      inputs.map(async ({ role, media_id }) => {
        const given = role === "reference" ? undefined : named[role];
        const id = media_id ?? (given ? fileAt(given) : null);
        const signed = id ? await options.media.urlFor(id, SESSION_FOR_S + 60) : given;
        const url = callable(signed?.startsWith("/") ? `${(await options.origin?.()) ?? ""}${signed}` : signed);
        if (!url) throw new NotAvailable(app, id && signed ? "This instance can’t be reached from the internet, so a model can’t be given your file. Nothing was started." : "That file can’t be given to a model. Choose one from your library. Nothing was started.");
        return { role, url: url.href };
      }),
    );

  return {
    async startedAs(operationRef, request) {
      const record = await find(await referencedId(account, operationRef));
      return record ? again(record, request) : null;
    },

    async create(request, inputs, operationRef, seconds) {
      const [profile, from] = await Promise.all([options.profileFor(request.app), offering(sized(request, seconds))]);
      if (!from) throw await unoffered(request);
      const quoted = await price(request.app, from);
      if (!profile || profile.profile.kind !== request.kind || (inputs.length > 0 && !profile.profile.session)) throw new NotAvailable(request.app, "That can’t be made here yet.");
      if (!quoted) throw new NotAvailable(request.app, "Nobody is saying what this costs right now, so nothing was started.");
      const held = await balance();
      if (held && !held.active) throw new GenerationRefused("account_paused", "Your account is paused, so nothing was started.");
      if (!held || held.credits < quoted.credits) throw new GenerationRefused("insufficient_credits", `This costs ${amountWords(quoted.credits, pricing)} and the balance doesn't cover it. Nothing was started.`);

      const handed = inputs.length > 0 ? await handOver(request.app, inputs, request) : null;
      const id = operationRef === undefined ? `gen_${token()}` : await referencedId(account, operationRef);
      const submission: GenerationRecord["submission"] = profile.profile.session ? sessionOpening(from.app, id) : { app: from.app, path: profile.profile.path, method: "POST", mode: "async", payload: profile.profile.payload(request, profile.model), timeout_s: profile.profile.timeoutSeconds, max_attempts: 2, operation_ref: id };
      const record: GenerationRecord = { id, user_id: account.userId, workspace_id: account.workspaceId, api_key_id: options.apiKeyId ?? null, app: request.app, job_id: null, submission, profile: profile.profile.id, request, inputs, handed, state: "queued", failure_code: null, paid: false, media_id: null, result_expires_at: null, checked_at: stamp(), collecting_until: null, created_at: stamp(), started_at: null, ended_at: null, settle_at: null, given_back_at: null, notice_at: (await options.noticeWanted?.()) ? stamp() : null, notice_failures: 0 };
      const placed = await place(record);
      if (placed === "taken") {
        // The same reference arrived twice at once, and the other one got here first.
        const first = await find(id);
        if (first) return again(first, request);
        throw new GenerationRefused("busy", "Busy right now. Try again in a moment. Nothing was started.");
      }
      if (placed === "full") {
        throw new GenerationRefused("too_many_in_progress", `${openLimit} things are being made already. Wait for one to finish, or cancel one that is still waiting.`);
      }
      try {
        if (opensSession(submission)) return await openedNow(record, submission);
        const job = await submitJob(engine, submission);
        // A job that is new hasn't ended. This one was made under the same reference before, and what it made has
        // since been deleted here: it isn't copied back, and its cost isn't looked at again.
        if (job.state !== "queued" && job.state !== "running" && (await store.discard(id))) throw new GenerationRefused("operation_ref_conflict", USED_UP);
        return await view((await store.change(id, { job_id: job.id, state: job.state === "running" ? "running" : "queued" })) ?? record, false);
      } catch (cause) {
        if (cause instanceof GenerationRefused) throw cause;
        // `no_capacity` with no job is the engine at its own limit, on the sessions it holds for one person or in all.
        if (cause instanceof EngineError && (cause.code === "busy" || (cause.code === "no_capacity" && cause.jobId === null)) && (await store.discard(id))) {
          throw new GenerationRefused("busy", "Busy right now. Try again in a moment. Nothing was started.");
        }
        if (refusedOutright(cause) && (await store.discard(id))) {
          if (cause.code === "operation_conflict") throw new GenerationRefused("operation_ref_conflict", USED_UP);
          if (cause.status === 402) throw new GenerationRefused("insufficient_credits", "The balance doesn't cover this. Nothing was started.");
          throw cause;
        }
        // The answer was lost, and the job may be there. The next read sends the same request again, which the
        // engine answers with the job it made, so it is never made twice.
        if (opensSession(submission)) driveOn(id);
        return view((await store.get(id)) ?? record, false);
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
      // A session is paid for as it opens, so there is nothing left to stop.
      if (opensSession(record.submission)) throw started;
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

    async quote(request, seconds) {
      const from = await offering(sized(request, seconds));
      if (!from) throw await unoffered(request);
      const quoted = await price(request.app, from);
      if (!quoted) throw new NotAvailable(request.app, "Nobody is saying what this costs right now.");
      const held = await balance().catch(() => null);
      return { ...quoted, affordable: held !== null && held.active && held.credits >= quoted.credits };
    },
  };
}
