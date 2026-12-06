import { MEMORY_LIMITS, keywordsOf } from "@livepeer/api-client/memory";

import type { DeviceMemories } from "./device-memories";
import type { MemoryCalls } from "./device-memory";
import { keepMemories } from "./keep-memories";
import type { KeptMemory } from "./kept-memory";

/** A memory a person writes themselves matters enough to go with every message, as a standing memory does. */
export const WRITTEN_IMPORTANCE = 8;

type Embed = Pick<MemoryCalls, "embedTexts">;

/** A memory's text as it is kept: one line, cut to length. Empty when there is nothing in it. */
export function memoryText(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, MEMORY_LIMITS.text);
}

/** What a text needs to be found again: its keywords and, where the instance makes them, its vector. */
async function findable(text: string, calls: Embed): Promise<Pick<KeptMemory, "tokens" | "vector" | "model">> {
  const made = await calls.embedTexts([text]).catch(() => null);
  const vector = made?.model ? (made.vectors[0] ?? null) : null;
  return { tokens: keywordsOf(text), vector, model: vector ? (made?.model ?? null) : null };
}

/**
 * Keeps a memory the person wrote themselves. One that says nearly the same as an older one replaces it.
 * Answers with what was kept, or null when there was nothing to keep.
 */
export async function writeMemory(store: DeviceMemories, account: string, text: string, calls: Embed, options: { now?: () => Date; id?: () => string } = {}): Promise<KeptMemory | null> {
  const clean = memoryText(text);
  if (!clean) return null;
  const id = options.id?.() ?? crypto.randomUUID();
  const memory: KeptMemory = {
    key: `${account}:${id}`,
    account,
    id,
    text: clean,
    ...(await findable(clean, calls)),
    importance: WRITTEN_IMPORTANCE,
    source: "written",
    conversation_id: null,
    character_slug: null,
    created_at: (options.now?.() ?? new Date()).toISOString(),
    used_at: null,
  };
  const change = keepMemories(await store.list(account), [memory]);
  await store.change(change.put, change.remove);
  return change.put.find((kept) => kept.key === memory.key) ?? null;
}

/**
 * Changes what a kept memory says, and makes it findable by its new words. A memory the person has corrected is
 * theirs from then on, and matters as one they wrote. Answers null when the new text is empty: delete it instead.
 */
export async function rewriteMemory(store: DeviceMemories, memory: KeptMemory, text: string, calls: Embed): Promise<KeptMemory | null> {
  const clean = memoryText(text);
  if (!clean) return null;
  if (clean === memory.text) return memory;
  const next: KeptMemory = { ...memory, text: clean, ...(await findable(clean, calls)), importance: Math.max(memory.importance, WRITTEN_IMPORTANCE), source: "written" };
  await store.change([next], []);
  return next;
}

export async function forgetMemory(store: DeviceMemories, memory: KeptMemory): Promise<void> {
  await store.change([], [memory.key]);
}
