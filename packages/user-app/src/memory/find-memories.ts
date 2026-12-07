import { MEMORY_LIMITS, keywordsOf, likeness, unpackVector } from "@livepeer/api-client/memory";

import type { KeptMemory } from "./kept-memory";

/** What a message is searched by: its keywords, and its vector when one could be made in time. */
export interface MemoryQuery {
  text: string;
  vector: string | null;
  model: string | null;
}

/**
 * How alike a memory's meaning has to be to a message to count without sharing a word with it. Set against the
 * instance's model on 6 December 2026: unrelated messages scored up to 0.19 against a set of memories, and
 * messages that meant the same in other words mostly 0.33 and over.
 */
export const MEANING_FLOOR = 0.25;
/** A memory this important is about the person's taste or work as a whole. */
const ALWAYS_WORTH_KNOWING = 7;
/** How many of those go with every message. */
const STANDING = 2;
const RANK_CONSTANT = 60;
const K1 = 1.2;
const B = 0.75;

/** How well each memory's keywords fit the query's, by BM25. Memories that share no keyword are left out. */
export function keywordScores(memories: ReadonlyArray<KeptMemory>, queryTokens: ReadonlyArray<string>): Map<string, number> {
  const scores = new Map<string, number>();
  if (memories.length === 0 || queryTokens.length === 0) return scores;
  const wanted = [...new Set(queryTokens)];
  const inHowMany = new Map<string, number>();
  for (const memory of memories) for (const token of new Set(memory.tokens)) inHowMany.set(token, (inHowMany.get(token) ?? 0) + 1);
  const average = memories.reduce((sum, memory) => sum + memory.tokens.length, 0) / memories.length || 1;
  for (const memory of memories) {
    let score = 0;
    for (const token of wanted) {
      const times = memory.tokens.filter((own) => own === token).length;
      if (times === 0) continue;
      const found = inHowMany.get(token) ?? 0;
      const rarity = Math.log(1 + (memories.length - found + 0.5) / (found + 0.5));
      score += (rarity * times * (K1 + 1)) / (times + K1 * (1 - B + (B * memory.tokens.length) / average));
    }
    if (score > 0) scores.set(memory.key, score);
  }
  return scores;
}

/** How alike each memory's meaning is to the query's. Only vectors from the query's own model are compared. */
export function meaningScores(memories: ReadonlyArray<KeptMemory>, query: Pick<MemoryQuery, "vector" | "model">): Map<string, number> {
  const scores = new Map<string, number>();
  if (!query.vector || !query.model) return scores;
  const asked = unpackVector(query.vector);
  for (const memory of memories) if (memory.vector && memory.model === query.model) scores.set(memory.key, likeness(asked, unpackVector(memory.vector)));
  return scores;
}

function ranks(scores: Map<string, number>): Map<string, number> {
  return new Map([...scores.entries()].sort((a, b) => b[1] - a[1]).map(([key], index) => [key, index + 1]));
}

/**
 * The memories to send with a message. Keywords and meaning are each ranked and the two rankings merged, a short
 * message leaning on keywords and a longer one on meaning. A memory is found only if it shares a keyword or is
 * close enough in meaning, so a message about nothing in particular finds nothing. The two most important
 * memories go with every message all the same, after what was found: a request such as "another one like last
 * time" is close in meaning to nothing, and is exactly when a person leans on being known.
 */
export function findMemories(memories: ReadonlyArray<KeptMemory>, query: MemoryQuery, limit: number = MEMORY_LIMITS.sent): KeptMemory[] {
  const tokens = keywordsOf(query.text);
  const byKeyword = keywordScores(memories, tokens);
  const byMeaning = meaningScores(memories, query);
  const keywordRank = ranks(byKeyword);
  const meaningRank = ranks(byMeaning);
  const short = query.text.trim().split(/\s+/).filter(Boolean).length <= 4;
  const weight = short ? { keyword: 0.7, meaning: 0.3 } : { keyword: 0.3, meaning: 0.7 };
  const scored = memories.flatMap((memory) => {
    const fits = byKeyword.has(memory.key) || (byMeaning.get(memory.key) ?? 0) >= MEANING_FLOOR;
    if (!fits) return [];
    const keyword = keywordRank.get(memory.key);
    const meaning = meaningRank.get(memory.key);
    const score = (keyword ? weight.keyword / (RANK_CONSTANT + keyword) : 0) + (meaning ? weight.meaning / (RANK_CONSTANT + meaning) : 0);
    return [{ memory, score }];
  });
  const found = scored.sort((a, b) => b.score - a.score || b.memory.importance - a.memory.importance).map((entry) => entry.memory);
  const standing = memories
    .filter((memory) => memory.importance >= ALWAYS_WORTH_KNOWING)
    .sort((a, b) => b.importance - a.importance || b.created_at.localeCompare(a.created_at))
    .slice(0, Math.min(STANDING, limit));
  const always = new Set(standing.map((memory) => memory.key));
  return [...found.filter((memory) => !always.has(memory.key)).slice(0, limit - standing.length), ...standing];
}
