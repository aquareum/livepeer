import { MEMORY_LIMITS, isPrivate, keywordsOf, packVector } from "../memory";
import type { Embeddings, MemoryDraft, MemoryWindowEntry } from "../types";

/** The name the mock's vectors are kept under, so they are never compared with a real model's. */
export const MOCK_EMBEDDING_MODEL = "sample-words-256";
const DIMENSIONS = 256;

/** What a person says about themselves, and the note it becomes. The first that fits a sentence wins. */
const STATEMENTS: ReadonlyArray<{ said: RegExp; note: (what: string) => string; importance: number }> = [
  { said: /\b(?:my name is|call me)\s+(.+)/i, note: (what) => `Goes by ${what}`, importance: 8 },
  { said: /\bi(?: am|'m|’m) (?:working on|making|shooting|building|in the middle of)\s+(.+)/i, note: (what) => `Is working on ${what}`, importance: 7 },
  { said: /\bi (?:don't|don’t|do not|never) (?:like|want|use)\s+(.+)/i, note: (what) => `Dislikes ${what}`, importance: 6 },
  { said: /\bi (?:hate|can't stand|can’t stand)\s+(.+)/i, note: (what) => `Dislikes ${what}`, importance: 6 },
  { said: /\bi (?:always|usually|mostly) (?:want|use|shoot|go for|make)\s+(.+)/i, note: (what) => `Usually goes for ${what}`, importance: 6 },
  { said: /\bi (?:really )?(?:prefer|like|love)\s+(.+)/i, note: (what) => `Likes ${what}`, importance: 5 },
];

/**
 * The mock's memories: what the person plainly said about themselves in the conversation, each as one note.
 * Rules over the words stand in for the model, so the same conversation always gives the same notes.
 */
export function extractStoredMemories(window: ReadonlyArray<MemoryWindowEntry>, known: ReadonlyArray<string>): MemoryDraft[] {
  const kept = new Set(known.map((text) => text.trim().toLowerCase()));
  const drafts: MemoryDraft[] = [];
  const sentences = window.filter((entry) => entry.role === "user").flatMap((entry) => entry.text.split(/(?<=[.!?])\s+|\n+/));
  for (const sentence of sentences) {
    for (const { said, note, importance } of STATEMENTS) {
      const what = said.exec(sentence)?.[1]?.replace(/[.!?…\s]+$/, "");
      if (!what) continue;
      const text = `${note(what)}.`.slice(0, MEMORY_LIMITS.text);
      if (!isPrivate(text) && !kept.has(text.toLowerCase())) {
        kept.add(text.toLowerCase());
        drafts.push({ text, importance });
      }
      break;
    }
  }
  return drafts.sort((a, b) => b.importance - a.importance).slice(0, MEMORY_LIMITS.drafts);
}

function hash(word: string): number {
  let value = 2166136261;
  for (let index = 0; index < word.length; index += 1) value = Math.imul(value ^ word.charCodeAt(index), 16777619);
  return value >>> 0;
}

/**
 * The mock's vectors: each keyword adds to one place chosen by its hash, so texts that share words land near
 * each other and the same text always gives the same vector. A text with no keywords is all zeros, alike to nothing.
 */
export function embedStoredTexts(texts: ReadonlyArray<string>): Embeddings {
  const vectors = texts.map((text) => {
    const vector = new Array<number>(DIMENSIONS).fill(0);
    for (const word of keywordsOf(text)) {
      const hashed = hash(word);
      const place = hashed % DIMENSIONS;
      vector[place] = (vector[place] ?? 0) + (hashed & 0x100 ? 1 : -1);
    }
    return packVector(vector);
  });
  return { model: MOCK_EMBEDDING_MODEL, dimensions: DIMENSIONS, vectors };
}
