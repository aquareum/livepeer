import { secondsCharged } from "@livepeer/config/session-apps";
import { resolveInputs, stillFrom } from "../generation-inputs";
import type { Generation, GenerationFailure, GenerationFilter, GenerationInput, GenerationRequest, MockArtwork } from "../types";
import { creditsFor, USUAL_PRICING, type MarkupRule } from "../provider/types";
import { offeringFor } from "../generation/sizes";
import { MOCK_OFFERINGS, sampleCost } from "./offerings";
import { sampleOf } from "./samples";
import { shared, type Owner } from "./shared";

/** Realistic latency for mocked calls. */
export function latency(min = 180, max = 420): Promise<void> {
  const ms = process.env.MOCK_DELAYS === "0" ? 0 : min + Math.random() * (max - min);
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const RENDER_MS: Record<GenerationRequest["kind"], number> = { video: 9000, image: 2600, audio: 4200 };
const QUEUE_MS = 1200;
/**
 * Words in a prompt that make the mock take a path a real job can: `#wait` holds the job in the queue long
 * enough to cancel it, and `#fail` ends it without a result. Listed in docs/data-sources.md.
 */
const WAITS = /#wait\b/i;
const FAILS = /#fail\b/i;
const LONG_QUEUE_MS = 45_000;

const CANCELLED: GenerationFailure = { code: "cancelled", message: "Cancelled. Nothing was charged." };
const DID_NOT_WORK: GenerationFailure = { code: "failed", message: "It didn’t work. Nothing was charged." };

interface StoredGeneration {
  generation: Generation;
  startedAt: number;
  /** Whose it is in a personal account. Null in a workspace, where `owner` says. */
  personal: string | null;
  /** How long the video it changes is, which is what it costs by. */
  seconds?: number | undefined;
  /** When its owner cancelled it, while it was still waiting. */
  cancelledAt: number | null;
  /** The workspace it was made in and by whom; null in a personal account. */
  owner: Owner | null;
}

const generations = shared("generations", () => new Map<string, StoredGeneration>());
let sequence = 0;

function artworkFor(prompt: string, variant: number): MockArtwork {
  let hash = variant * 7919;
  for (const char of prompt) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const base = hash % 360;
  return { hues: [base, (base + 48) % 360, (base + 200) % 360], seed: hash % 97 };
}

/** The length a sample video's price is for, in seconds. */
const PRICED_SECONDS = 5;

/** What the network is paid for a mocked generation, in dollars: its size's price where its model is sold by size, or else its model's, and for a video more when it is longer or at 1080p. */
function generationCost(request: GenerationRequest): number {
  const sold = offeringFor(request.app, { resolution: request.resolution, seconds: request.duration_seconds }, MOCK_OFFERINGS);
  if (sold && sold.app !== request.app) return sampleCost(sold.app);
  const each = sampleCost(request.app);
  return request.kind === "video" ? each * ((request.duration_seconds ?? PRICED_SECONDS) / PRICED_SECONDS) * (request.resolution === "1080p" ? 1.6 : 1) : each;
}

/** Credits for a mocked generation, at the instance's own rule. */
export const quoteCredits = (request: GenerationRequest, pricing: MarkupRule = USUAL_PRICING): number => creditsFor(generationCost(request), request.app, pricing);

/**
 * `startDelayMs` holds the job in the queue, for a generation an agent starts partway through a turn. `inputs`
 * are the request's inputs as the caller's library describes them; without them, a request's inputs are read
 * as addresses, which is how the agent names a portrait. `id` is given for one started under a caller's own reference.
 */
export function createStoredGeneration(request: GenerationRequest, startDelayMs = 0, owner: Owner | null = null, inputs: GenerationInput[] = resolveInputs(request, []), userId: string | null = null, id?: string, seconds?: number): Generation {
  sequence += 1;
  const generation: Generation = {
    id: id ?? `gen_${Date.now().toString(36)}${sequence.toString(36)}`,
    state: "queued",
    progress: null,
    typical_seconds: Math.round(RENDER_MS[request.kind] / 1000),
    request,
    inputs,
    credits_charged: quoteCredits(request),
    credits_final: false,
    failure: null,
    media_id: null,
    image: null,
    video: null,
    created_at: new Date().toISOString(),
    artwork: artworkFor(request.prompt, sequence),
  };
  generations.set(generation.id, { generation, startedAt: Date.now() + startDelayMs, cancelledAt: null, seconds, owner, personal: owner ? null : userId });
  return generation;
}

/**
 * Puts back a generation this process no longer holds, such as after a restart, from what was asked for and
 * when it started. One it still holds is left as it is.
 */
export function restoreStoredGeneration(id: string, request: GenerationRequest, startAt: number, owner: Owner | null, userId: string | null = null): void {
  if (generations.has(id)) return;
  const variant = [...id].reduce((total, char) => total + char.charCodeAt(0), 0);
  const generation: Generation = {
    id,
    state: "queued",
    progress: null,
    typical_seconds: Math.round(RENDER_MS[request.kind] / 1000),
    request,
    inputs: resolveInputs(request, []),
    credits_charged: quoteCredits(request),
    credits_final: false,
    failure: null,
    media_id: null,
    image: null,
    video: null,
    created_at: new Date(startAt).toISOString(),
    artwork: artworkFor(request.prompt, variant),
  };
  generations.set(id, { generation, startedAt: startAt, cancelledAt: null, owner, personal: owner ? null : userId });
}

/** Whose a generation is, so its result is saved to the right library. Undefined when there is no such generation. */
export function generationOwner(id: string): Owner | null | undefined {
  return generations.get(id)?.owner;
}

/** How long the video a generation changes is. Undefined for any other. */
export const generationSeconds = (id: string): number | undefined => generations.get(id)?.seconds;

/** A request as it is priced: at the length of the video it changes, when it changes one. */
export const sizedAs = (request: GenerationRequest, seconds: number | undefined): GenerationRequest => (seconds === undefined ? request : { ...request, duration_seconds: secondsCharged(request.app, seconds) });

/** Forgets every generation, so one test's work in flight doesn't count against the next. */
export function forgetStoredGenerations(): void {
  generations.clear();
  capabilityRuns.length = 0;
}

/** The id a finished generation has in the library. */
export const mediaIdOf = (generationId: string): string => `med_${generationId}`;

/** A sample of what was asked for. An edited picture is the picture it started from, which is closer than any sample. */
function resultOf({ request, inputs }: Generation): Pick<Generation, "image" | "video"> {
  const from = request.kind === "image" ? stillFrom(inputs) : null;
  return from ? { image: from, video: null } : sampleOf(request);
}

function resolve(stored: StoredGeneration): Generation {
  const { generation } = stored;
  if (stored.cancelledAt !== null) return { ...generation, state: "failed", credits_charged: 0, credits_final: true, failure: CANCELLED };
  const elapsed = Date.now() - stored.startedAt;
  const queue = WAITS.test(generation.request.prompt) ? LONG_QUEUE_MS : QUEUE_MS;
  if (elapsed < queue) return generation;
  if (elapsed - queue < RENDER_MS[generation.request.kind]) return { ...generation, state: "running" };
  if (FAILS.test(generation.request.prompt)) return { ...generation, state: "failed", credits_charged: 0, credits_final: true, failure: DID_NOT_WORK };
  return { ...generation, ...resultOf(generation), state: "succeeded", credits_final: true, media_id: mediaIdOf(generation.id) };
}

export function readStoredGeneration(id: string): Generation | null {
  const stored = generations.get(id);
  return stored ? resolve(stored) : null;
}

/** What someone made in an account, newest first. In a workspace without a `userId`, everyone's. */
export function listStoredGenerations(scope: string | null, userId: string | null, filter: GenerationFilter = {}): Generation[] {
  return [...generations.values()]
    .filter((stored) => (scope ? stored.owner?.scope === scope && (userId === null || stored.owner.person === userId) : stored.owner === null && stored.personal === userId))
    .map(resolve)
    .filter((generation) => !filter.open || generation.state === "queued" || generation.state === "running")
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** A job someone ran on a sample instance, as its engine would know it. */
export interface MadeJob {
  id: string;
  /** The account it was charged to: a person's, a shared key's or a workspace's. */
  account: string;
  app: string;
  /** What the network is paid for it, in dollars. Nothing when no runner took it. */
  cost: number;
  state: "queued" | "running" | "succeeded" | "failed";
  cancelled: boolean;
  createdAt: number;
  startedAt: number | null;
  endedAt: number | null;
}

const capabilityRuns = shared("capability-runs", (): MadeJob[] => []);

/** Notes a capability that was run and answered at once, so it is among the instance's jobs. */
/** Remembers a run, and answers with the id of its job. */
export function noteCapabilityRun(run: Pick<MadeJob, "account" | "app" | "cost"> & { elapsedMs: number }): string {
  const endedAt = Date.now();
  const startedAt = endedAt - run.elapsedMs;
  const id = `run_${endedAt.toString(36)}${capabilityRuns.length.toString(36)}`;
  capabilityRuns.push({ id, account: run.account, app: run.app, cost: run.cost, state: "succeeded", cancelled: false, createdAt: startedAt, startedAt, endedAt });
  return id;
}

/** Every job run here since this process started, beside the sample ones. */
export function madeJobs(): MadeJob[] {
  const made = [...generations.values()].flatMap((stored): MadeJob[] => {
    const account = stored.owner?.scope ?? stored.personal;
    if (!account) return [];
    const { id, request, state } = resolve(stored);
    const createdAt = Date.parse(stored.generation.created_at);
    const cancelled = stored.cancelledAt !== null;
    const startedAt = state === "queued" || cancelled ? null : stored.startedAt + (WAITS.test(request.prompt) ? LONG_QUEUE_MS : QUEUE_MS);
    const endedAt = cancelled ? stored.cancelledAt : startedAt !== null && state !== "running" ? startedAt + RENDER_MS[request.kind] : null;
    return [{ id, account, app: request.app, cost: state === "running" || state === "succeeded" ? generationCost(request) : 0, state, cancelled, createdAt, startedAt, endedAt }];
  });
  return [...made, ...capabilityRuns];
}

/** What an account has spent on jobs run here, on top of what its sample budget says. */
export const spentHere = (account: string): number => madeJobs().reduce((total, job) => total + (job.account === account && job.state === "succeeded" ? job.cost : 0), 0);

/**
 * Cancels a generation that is still waiting. Answers with it as it now is, or with `"started"` when a
 * runner already has it, which nothing can stop. Cancelling a cancelled one answers with it again.
 */
export function cancelStoredGeneration(id: string): Generation | "started" | null {
  const stored = generations.get(id);
  if (!stored) return null;
  const now = resolve(stored);
  if (now.failure?.code === "cancelled") return now;
  if (now.state !== "queued") return "started";
  stored.cancelledAt = Date.now();
  return resolve(stored);
}
