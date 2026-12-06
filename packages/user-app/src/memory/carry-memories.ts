import { MEMORY_LIMITS, keywordsOf } from "@livepeer/api-client/memory";

import type { DeviceMemories } from "./device-memories";
import type { MemoryCalls } from "./device-memory";
import { keepMemories } from "./keep-memories";
import { MAX_MEMORIES, type KeptMemory } from "./kept-memory";
import { memoryText } from "./write-memory";

/**
 * Carrying memories from one device to another (`docs/memory.md`, M16): a file the person saves here and opens
 * there. Nothing syncs, and the file never passes through the instance. It holds the sentences and what was
 * known about them, and no vectors: those belong to a model, and the device that opens the file makes its own.
 */
export interface MemoryFile {
  /** The file's format. A device refuses one it doesn't know. */
  livepeer_memories: 1;
  exported_at: string;
  memories: Array<Pick<KeptMemory, "text" | "importance" | "source" | "created_at" | "conversation_id" | "character_slug">>;
}

/** A file that isn't a memory export, or one from a later version this device can't read. */
export class MemoryFileRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MemoryFileRefused";
  }
}

export function exportMemories(memories: ReadonlyArray<KeptMemory>, now: Date = new Date()): MemoryFile {
  return {
    livepeer_memories: 1,
    exported_at: now.toISOString(),
    memories: memories.map(({ text, importance, source, created_at, conversation_id, character_slug }) => ({ text, importance, source, created_at, conversation_id, character_slug })),
  };
}

/** The name an export is saved under. */
export function exportName(now: Date = new Date()): string {
  return `livepeer-memories-${now.toISOString().slice(0, 10)}.json`;
}

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);

/**
 * The memories in a file, cleaned to what a device keeps. An entry with no words is passed over, and anything
 * else it doesn't say is given a plain default, so a file a person edited by hand still opens.
 */
export function readMemoryFile(contents: string, now: Date = new Date()): MemoryFile["memories"] {
  let file: unknown;
  try {
    file = JSON.parse(contents);
  } catch {
    throw new MemoryFileRefused("That file isn’t a memory export.");
  }
  const { livepeer_memories: version, memories } = (file ?? {}) as Record<string, unknown>;
  if (typeof version !== "number" || !Array.isArray(memories)) throw new MemoryFileRefused("That file isn’t a memory export.");
  if (version !== 1) throw new MemoryFileRefused("That export was made by a newer version and can’t be read here.");
  return memories.slice(0, MAX_MEMORIES).flatMap((entry): MemoryFile["memories"] => {
    if (entry === null || typeof entry !== "object") return [];
    const given = entry as Record<string, unknown>;
    const clean = memoryText(text(given.text) ?? "");
    if (!clean) return [];
    const made = text(given.created_at);
    return [
      {
        text: clean,
        importance: typeof given.importance === "number" && Number.isFinite(given.importance) ? Math.min(10, Math.max(1, Math.round(given.importance))) : 5,
        source: given.source === "conversation" ? "conversation" : "written",
        created_at: made && !Number.isNaN(Date.parse(made)) ? new Date(made).toISOString() : now.toISOString(),
        conversation_id: text(given.conversation_id),
        character_slug: text(given.character_slug),
      },
    ];
  });
}

/**
 * Adds a file's memories to what this device keeps. One already here in the same words is left alone, and one
 * that says nearly the same as a kept memory replaces it, as a new memory does. Vectors are asked for a few at
 * a time until the instance declines, and whatever is left is found by its words until they are made later.
 */
export async function importMemories(store: DeviceMemories, account: string, contents: string, calls: Pick<MemoryCalls, "embedTexts">, options: { now?: () => Date; id?: () => string } = {}): Promise<{ added: number; alreadyHere: number }> {
  const now = options.now?.() ?? new Date();
  const kept = await store.list(account);
  const here = new Set(kept.map((memory) => memory.text.toLowerCase()));
  const read = readMemoryFile(contents, now);
  const wanted = read.filter((entry) => !here.has(entry.text.toLowerCase()) && here.add(entry.text.toLowerCase()));

  const vectors = new Map<number, Pick<KeptMemory, "vector" | "model">>();
  for (let from = 0; from < wanted.length; from += MEMORY_LIMITS.embedTexts) {
    const made = await calls.embedTexts(wanted.slice(from, from + MEMORY_LIMITS.embedTexts).map((entry) => entry.text)).catch(() => null);
    // No model, or this person's limit for the minute is reached: the rest go without, and are made later.
    if (!made?.model) break;
    made.vectors.forEach((vector, index) => vectors.set(from + index, { vector, model: made.model }));
  }

  const fresh = wanted.map((entry, index): KeptMemory => {
    const id = options.id?.() ?? crypto.randomUUID();
    return { key: `${account}:${id}`, account, id, ...entry, tokens: keywordsOf(entry.text), ...(vectors.get(index) ?? { vector: null, model: null }), used_at: null };
  });
  const change = keepMemories(kept, fresh);
  await store.change(change.put, change.remove);
  const added = change.put.filter((memory) => fresh.some((made) => made.key === memory.key)).length;
  return { added, alreadyHere: read.length - wanted.length };
}
