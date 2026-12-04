import { resolveInputs } from "../generation-inputs";
import type { Generation, GenerationFailure, GenerationFilter, GenerationInput, GenerationRequest, MockArtwork } from "../types";
import type { Owner } from "./shared";

/** Realistic latency for mocked calls. */
export function latency(min = 180, max = 420): Promise<void> {
  const ms = min + Math.random() * (max - min);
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
  /** When its owner cancelled it, while it was still waiting. */
  cancelledAt: number | null;
  /** The workspace it was made in and by whom; null in a personal account. */
  owner: Owner | null;
}

const generations = new Map<string, StoredGeneration>();
let sequence = 0;

function artworkFor(prompt: string, variant: number): MockArtwork {
  let hash = variant * 7919;
  for (const char of prompt) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const base = hash % 360;
  return { hues: [base, (base + 48) % 360, (base + 200) % 360], seed: hash % 97 };
}

/**
 * Credits for a mocked generation. Video: 11 per second at 720p, 1.6x at 1080p. Audio: 1 per
 * second. Image: 4 each.
 */
export function quoteCredits(request: GenerationRequest): number {
  if (request.kind === "image") return 4;
  const seconds = request.duration_seconds ?? 5;
  if (request.kind === "audio") return Math.round(seconds);
  return Math.round((request.resolution === "1080p" ? 17.6 : 11) * seconds);
}

/**
 * `startDelayMs` holds the job in the queue, for a generation an agent starts partway through a turn. `inputs`
 * are the request's inputs as the caller's library describes them; without them, a request's inputs are read
 * as addresses, which is how the agent names a portrait.
 */
export function createStoredGeneration(request: GenerationRequest, startDelayMs = 0, owner: Owner | null = null, inputs: GenerationInput[] = resolveInputs(request, []), userId: string | null = null): Generation {
  sequence += 1;
  const generation: Generation = {
    id: `gen_${Date.now().toString(36)}${sequence.toString(36)}`,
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
  generations.set(generation.id, { generation, startedAt: Date.now() + startDelayMs, cancelledAt: null, owner, personal: owner ? null : userId });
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

/** Forgets every generation, so one test's work in flight doesn't count against the next. */
export function forgetStoredGenerations(): void {
  generations.clear();
}

/** The id a finished generation has in the library. */
export const mediaIdOf = (generationId: string): string => `med_${generationId}`;

function resolve(stored: StoredGeneration): Generation {
  const { generation } = stored;
  if (stored.cancelledAt !== null) return { ...generation, state: "failed", credits_charged: 0, credits_final: true, failure: CANCELLED };
  const elapsed = Date.now() - stored.startedAt;
  const queue = WAITS.test(generation.request.prompt) ? LONG_QUEUE_MS : QUEUE_MS;
  if (elapsed < queue) return generation;
  if (elapsed - queue < RENDER_MS[generation.request.kind]) return { ...generation, state: "running" };
  if (FAILS.test(generation.request.prompt)) return { ...generation, state: "failed", credits_charged: 0, credits_final: true, failure: DID_NOT_WORK };
  return { ...generation, state: "succeeded", credits_final: true, media_id: mediaIdOf(generation.id) };
}

export function readStoredGeneration(id: string): Generation | null {
  const stored = generations.get(id);
  return stored ? resolve(stored) : null;
}

/** An account's generations, newest first: a workspace's by its scope, a person's own by their id. */
export function listStoredGenerations(scope: string | null, userId: string | null, filter: GenerationFilter = {}): Generation[] {
  return [...generations.values()]
    .filter((stored) => (scope ? stored.owner?.scope === scope : stored.owner === null && stored.personal === userId))
    .map(resolve)
    .filter((generation) => !filter.open || generation.state === "queued" || generation.state === "running")
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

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
