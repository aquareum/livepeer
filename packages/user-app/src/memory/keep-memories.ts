import { likeness, unpackVector } from "@livepeer/api-client/memory";

import { MAX_MEMORIES, type KeptMemory } from "./kept-memory";

/** How alike two memories' vectors have to be for the newer to replace the older. */
const SAME_BY_MEANING = 0.9;
/** The share of keywords two memories have to hold in common for the same, where there are no vectors. */
const SAME_BY_KEYWORDS = 0.8;

function sharedKeywords(a: ReadonlyArray<string>, b: ReadonlyArray<string>): number {
  const first = new Set(a);
  const second = new Set(b);
  if (first.size === 0 || second.size === 0) return 0;
  const both = [...first].filter((token) => second.has(token)).length;
  return both / (first.size + second.size - both);
}

/** Whether two memories say nearly the same thing: by meaning where both have a vector from one model, otherwise by keywords. */
export function saysTheSame(a: KeptMemory, b: KeptMemory): boolean {
  if (a.vector && b.vector && a.model && a.model === b.model) return likeness(unpackVector(a.vector), unpackVector(b.vector)) >= SAME_BY_MEANING;
  return sharedKeywords(a.tokens, b.tokens) >= SAME_BY_KEYWORDS;
}

/** What changes on the device when new memories arrive. */
export interface MemoryChange {
  put: KeptMemory[];
  /** Keys to delete. */
  remove: string[];
}

/**
 * Lays new memories over what is kept. One that says nearly the same as an old one replaces it and keeps the
 * older date, so a corrected note doesn't sit beside the one it corrects. Past the limit, the least important
 * go first, and among those the ones that have gone longest without being used.
 */
export function keepMemories(kept: ReadonlyArray<KeptMemory>, fresh: ReadonlyArray<KeptMemory>, limit: number = MAX_MEMORIES): MemoryChange {
  const held = new Map(kept.map((memory) => [memory.key, memory]));
  const put = new Map<string, KeptMemory>();
  const remove = new Set<string>();
  for (const memory of fresh) {
    const older = [...held.values()].find((other) => other.key !== memory.key && saysTheSame(other, memory));
    if (older) {
      held.delete(older.key);
      put.delete(older.key);
      remove.add(older.key);
    }
    const next = older ? { ...memory, created_at: older.created_at } : memory;
    held.set(next.key, next);
    put.set(next.key, next);
  }
  const lastUse = (memory: KeptMemory): string => memory.used_at ?? memory.created_at;
  const over = [...held.values()].sort((a, b) => a.importance - b.importance || lastUse(a).localeCompare(lastUse(b))).slice(0, Math.max(0, held.size - limit));
  for (const memory of over) {
    put.delete(memory.key);
    // One that never reached the device has nothing to delete there.
    if (kept.some((other) => other.key === memory.key)) remove.add(memory.key);
  }
  return { put: [...put.values()], remove: [...remove] };
}
