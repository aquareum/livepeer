import { MEMORY_LIMITS, keywordsOf } from "@livepeer/api-client/memory";
import type { Conversation, Embeddings, MemoryDraft, MemoryWindowEntry } from "@livepeer/api-client/types";

import type { DeviceMemories } from "./device-memories";
import { findMemories } from "./find-memories";
import { keepMemories } from "./keep-memories";
import type { KeptMemory } from "./kept-memory";

/** What the device asks the instance for. Each answers null when it couldn't be done, and nothing is kept. */
export interface MemoryCalls {
  embedTexts: (texts: string[]) => Promise<Embeddings | null>;
  extractMemories: (input: { messages: MemoryWindowEntry[]; known: string[] }) => Promise<MemoryDraft[] | null>;
}

/** The person's own choices (`Preferences.memory` and `makeMemories`), and how the device reaches the instance. */
export interface MemoryChoices {
  /** Whether the agent is told what this device remembers. */
  use: boolean;
  /** Whether new memories are written as the person talks. */
  make: boolean;
}

/** Memories are written after every this many of the agent's replies. */
export const REPLIES_BETWEEN = 3;
/** How long a message waits for its vector before it is sent with keywords alone. */
export const VECTOR_WAIT_MS = 400;
const EACH_SIDE = MEMORY_LIMITS.window / 2;

function within<T>(work: Promise<T | null>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

/**
 * What this device remembers that fits a message, as the sentences to send with it. With nothing kept, nothing
 * is asked of the instance. A vector that is slow or can't be made leaves the search to keywords.
 */
export async function recall(store: DeviceMemories, account: string, text: string, calls: Pick<MemoryCalls, "embedTexts">, options: { waitMs?: number; now?: () => Date } = {}): Promise<string[]> {
  const memories = await store.list(account);
  if (memories.length === 0 || !text.trim()) return [];
  const made = memories.some((memory) => memory.vector) ? await within(calls.embedTexts([text]), options.waitMs ?? VECTOR_WAIT_MS) : null;
  const found = findMemories(memories, { text, vector: made?.vectors[0] ?? null, model: made?.model ?? null });
  if (found.length === 0) return [];
  const at = (options.now?.() ?? new Date()).toISOString();
  await store.change(found.map((memory) => ({ ...memory, used_at: at })), []);
  return found.map((memory) => memory.text);
}

/** The end of a conversation as memories are written from it: the last five messages from each side, in order. */
export function windowOf(conversation: Conversation): MemoryWindowEntry[] {
  const said = conversation.messages.flatMap((message): MemoryWindowEntry[] => {
    const text = message.role === "user" ? message.text : message.state === "done" ? message.text : null;
    return text?.trim() ? [{ role: message.role, text }] : [];
  });
  const lastOf = (role: MemoryWindowEntry["role"]) => new Set(said.filter((entry) => entry.role === role).slice(-EACH_SIDE));
  const people = lastOf("user");
  const agents = lastOf("agent");
  return said.filter((entry) => people.has(entry) || agents.has(entry));
}

/** How many of the agent's replies in a conversation are finished. */
export function repliesIn(conversation: Conversation): number {
  return conversation.messages.filter((message) => message.role === "agent" && message.state === "done").length;
}

/**
 * Writes memories from a conversation when another three replies have finished since it was last read, and
 * keeps them on the device. Answers with what was newly kept. How far it has read is marked before the instance
 * is asked, so a failure waits for the next third reply and never asks about the same replies twice.
 */
export async function rememberFrom(store: DeviceMemories, account: string, conversation: Conversation, calls: MemoryCalls, options: { now?: () => Date; id?: () => string } = {}): Promise<KeptMemory[]> {
  const replies = repliesIn(conversation);
  if (replies === 0 || replies % REPLIES_BETWEEN !== 0) return [];
  if ((await store.repliesRead(account, conversation.id)) >= replies) return [];
  await store.markRead(account, conversation.id, replies);

  const window = windowOf(conversation);
  if (!window.some((entry) => entry.role === "user")) return [];
  const kept = await store.list(account);
  // What is kept near this conversation, so the same thing isn't written twice. Found by keyword: no call is spent on it.
  const about = window.filter((entry) => entry.role === "user").map((entry) => entry.text).join(" ");
  const known = findMemories(kept.filter((memory) => keywordsOf(about).some((token) => memory.tokens.includes(token))), { text: about, vector: null, model: null }, MEMORY_LIMITS.known).map((memory) => memory.text);
  const drafts = (await calls.extractMemories({ messages: window, known }).catch(() => null))?.filter((draft) => draft.importance >= MEMORY_LIMITS.keepFrom) ?? [];
  if (drafts.length === 0) return [];

  // Kept memories whose vectors are missing, or from a model no longer in use, ride along and are made again.
  const made = await calls.embedTexts([]).catch(() => null);
  const stale = made?.model ? kept.filter((memory) => memory.model !== made.model).slice(0, MEMORY_LIMITS.embedTexts - drafts.length) : [];
  const vectors = made?.model ? await calls.embedTexts([...drafts, ...stale].map((entry) => entry.text)).catch(() => null) : null;
  const vectorAt = (index: number): Pick<KeptMemory, "vector" | "model"> => (vectors?.model && vectors.vectors[index] ? { vector: vectors.vectors[index], model: vectors.model } : { vector: null, model: null });

  const at = (options.now?.() ?? new Date()).toISOString();
  const cast = conversation.messages.findLast((message) => message.role === "user");
  const fresh = drafts.map((draft, index): KeptMemory => {
    const id = options.id?.() ?? crypto.randomUUID();
    return {
      key: `${account}:${id}`,
      account,
      id,
      text: draft.text,
      tokens: keywordsOf(draft.text),
      ...vectorAt(index),
      importance: draft.importance,
      source: "conversation",
      conversation_id: conversation.id,
      character_slug: cast?.role === "user" ? (cast.cast?.slug ?? null) : null,
      created_at: at,
      used_at: null,
    };
  });
  const refreshed = stale.flatMap((memory, index) => {
    const vector = vectorAt(drafts.length + index);
    return vector.vector ? [{ ...memory, ...vector }] : [];
  });
  const refreshedKeys = new Map(refreshed.map((memory) => [memory.key, memory]));
  const change = keepMemories(kept.map((memory) => refreshedKeys.get(memory.key) ?? memory), fresh);
  const gone = new Set(change.remove);
  await store.change([...refreshed.filter((memory) => !gone.has(memory.key)), ...change.put], change.remove);
  return change.put.filter((memory) => fresh.some((made) => made.key === memory.key));
}

/**
 * Whether what was just kept is the first this device remembers for the account. A person is told once that
 * memories are being made, and where to find them. After that it happens quietly.
 */
export async function firstRemembered(store: DeviceMemories, account: string, kept: ReadonlyArray<KeptMemory>): Promise<boolean> {
  if (kept.length === 0) return false;
  const all = await store.list(account);
  return all.every((memory) => kept.some((made) => made.key === memory.key));
}
