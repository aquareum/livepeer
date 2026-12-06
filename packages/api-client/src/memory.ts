import type { ChatMessage } from "./agent/route";
import type { MemoryDraft, MemoryWindowEntry } from "./types";

/**
 * Memory (`docs/memory.md`): short notes on what a person likes and is working on, written out of their
 * conversations and kept on their own device. The instance writes a note and makes its vector when asked, and
 * keeps neither. This is what the instance and a device both need to agree on.
 */
export const MEMORY_LIMITS = {
  /** The most one memory says. */
  text: 200,
  /** The most memories a message carries to the agent. */
  sent: 5,
  /** The most of a conversation extraction reads: five messages from each side. */
  window: 10,
  windowChars: 600,
  /** The most kept memories extraction is shown, so it doesn't write them again. */
  known: 5,
  /** The most memories one extraction writes. */
  drafts: 3,
  /** The most texts one call turns into vectors, and the most of each that is read. */
  embedTexts: 16,
  embedChars: 600,
  /** A memory below this importance isn't worth keeping. */
  keepFrom: 4,
} as const;

/** The most an extraction's answer is given room for. */
export const EXTRACT_MAX_TOKENS = 300;

/** A request about memory that can't be carried out as sent. */
export class MemoryRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MemoryRefused";
  }
}

/** Too many texts were sent to be turned into vectors in a minute. The work is the instance's own, and it is limited. */
export class MemoryLimited extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MemoryLimited";
  }
}

function clip(text: string, limit: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > limit ? `${clean.slice(0, limit - 1).trimEnd()}…` : clean;
}

/** The memories a message carries, as the agent is shown them: text only, each once, cut to length. */
export function memoriesFrom(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const texts: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const text = clip(entry, MEMORY_LIMITS.text);
    if (!text || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    texts.push(text);
  }
  return texts.slice(0, MEMORY_LIMITS.sent);
}

/** The end of a conversation as extraction reads it. Refuses one with nothing from the person in it. */
export function memoryWindow(value: unknown): MemoryWindowEntry[] {
  if (!Array.isArray(value)) throw new MemoryRefused("messages is a list of what was said, oldest first.");
  const entries = value.flatMap((entry): MemoryWindowEntry[] => {
    if (entry === null || typeof entry !== "object") return [];
    const { role, text } = entry as Record<string, unknown>;
    if ((role !== "user" && role !== "agent") || typeof text !== "string" || !text.trim()) return [];
    return [{ role, text: clip(text, MEMORY_LIMITS.windowChars) }];
  });
  const recent = entries.slice(-MEMORY_LIMITS.window);
  if (!recent.some((entry) => entry.role === "user")) throw new MemoryRefused("messages needs at least one message from the person.");
  return recent;
}

/** The texts to turn into vectors. Refuses more than a call takes. */
export function textsToEmbed(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) throw new MemoryRefused("texts is a list of strings.");
  if (value.length > MEMORY_LIMITS.embedTexts) throw new MemoryRefused(`texts takes at most ${MEMORY_LIMITS.embedTexts} at a time.`);
  return (value as string[]).map((text) => clip(text, MEMORY_LIMITS.embedChars));
}

/**
 * What must never be written down about a person: who they are, health, money, belief, politics, sexuality,
 * where they live, and anything that reads as a secret. A memory travels to a GPU operator with a job, and
 * identity is removed from every job. The model is told so; this catches the plainest of what it
 * writes anyway, and is the mock's only guard. It is about the person, so a film about a church or a bank
 * is still a project worth a note.
 */
const PRIVATE =
  /\b((?:goes by|is called|is named|(?:their|his|her) (?:real |full |own )?name is)\b|diagnos\w*|medicat\w*|pregnan\w*|hiv|in therapy|salary|income|in debt|credit card|mortgage|bankrupt\w*|password|passcode|social security|passport number|home address|lives? (?:at|on)\b|(?:is|identifies as|votes?|voted)(?: for)?(?: an?| the)? (?:christian|muslim|jewish|hindu|buddhist|atheist|catholic|democrats?|republicans?|conservatives?|liberals?|gay|lesbian|bisexual|transgender|straight)\b)/i;

export function isPrivate(text: string): boolean {
  return PRIVATE.test(text);
}

const INSTRUCTIONS = [
  "You keep short notes for the assistant inside a product where people generate, edit and understand video and pictures. Read the end of a conversation and write down what is worth knowing the next time this person makes something.",
  "Worth a note: their taste in look, lens, light, colour and pace. Shapes and lengths they keep choosing. A project or series they are in the middle of. The names of characters and places in their work. What they said they dislike.",
  "Never worth a note: a single request and what was made for it, small talk, anything the assistant said about itself, the person's own name or anything else that says who they are, and anything about the person's health, money, religion, politics, sexuality, where they live, or that reads as a secret.",
  `Write at most ${MEMORY_LIMITS.drafts} notes, one on a line, as a number from 1 to 10 for how much it matters, then a bar, then the note. Each note is one plain sentence about the person, under ${MEMORY_LIMITS.text} characters, such as "7 | Prefers handheld shots in natural light." Do not repeat a note you are shown as already kept. If one of those is now wrong, write the corrected note. If nothing is worth a note, write the single word none.`,
].join("\n\n");

/** The messages sent to the model to write memories from the end of a conversation. */
export function extractionMessages(window: ReadonlyArray<MemoryWindowEntry>, known: ReadonlyArray<string>): ChatMessage[] {
  const said = window.map((entry) => `${entry.role === "user" ? "Person" : "Assistant"}: ${entry.text}`).join("\n");
  const kept = known.length > 0 ? `Already kept:\n${known.map((text) => `- ${text}`).join("\n")}\n\n` : "";
  return [
    { role: "system", content: INSTRUCTIONS },
    { role: "user", content: `${kept}The conversation:\n${said}` },
  ];
}

const DRAFT_LINE = /^\s*(?:[-*•]\s*)?(\d{1,2})\s*[|:.)\]-]\s*(.+?)\s*$/;

/**
 * The memories in a model's answer. A line that isn't a score and a note is passed over, so are a note already
 * kept, one that says something it must not, and one too slight to keep.
 */
export function parseDrafts(answer: string, known: ReadonlyArray<string> = []): MemoryDraft[] {
  const kept = new Set(known.map((text) => text.trim().toLowerCase()));
  const drafts: MemoryDraft[] = [];
  for (const line of answer.split("\n")) {
    const found = DRAFT_LINE.exec(line);
    if (!found) continue;
    const importance = Math.min(10, Math.max(1, Number(found[1])));
    const text = clip((found[2] ?? "").replace(/^["“]|["”]$/g, ""), MEMORY_LIMITS.text);
    if (!text || importance < MEMORY_LIMITS.keepFrom || isPrivate(text) || kept.has(text.toLowerCase())) continue;
    kept.add(text.toLowerCase());
    drafts.push({ text, importance });
  }
  return drafts.slice(0, MEMORY_LIMITS.drafts);
}

/** Words that say nothing about what a text is about. */
const COMMON = new Set(
  "a an and are as at be been but by can did do does for from had has have he her his i if in into is it its me my no not of on or our she so than that the their them then there these they this to up us was we were what when which who will with you your also always another any just like love made make more most need one please prefer really some usually very want".split(
    " ",
  ),
);

/** A word without its plural, so "shots" finds "shot". Nothing cleverer: a wrong guess loses more than it finds. */
function singular(word: string): string {
  if (word.length < 4 || /\d/.test(word)) return word;
  if (/(ch|sh|x|ss)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith("s") && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
  return word;
}

/**
 * A text's keywords: lower-cased words and numbers in the singular, without the common ones, each as often as it
 * appears. A shape such as 9:16 stays whole.
 */
export function keywordsOf(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+(?::[\p{N}]+)?/gu) ?? [])
    .filter((word) => word.length > 1 && !COMMON.has(word))
    .map(singular)
    .filter((word) => !COMMON.has(word));
}

/**
 * A vector as a device keeps it: scaled to unit length, one signed byte a number, in base64. A quarter the size
 * of the numbers it came from, and close enough that the order of a search doesn't change.
 */
export function packVector(vector: ReadonlyArray<number>): string {
  const length = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
  let bytes = "";
  for (const value of vector) bytes += String.fromCharCode(Math.round(Math.max(-1, Math.min(1, value / length)) * 127) & 0xff);
  return btoa(bytes);
}

/** The signed bytes of a packed vector. */
export function unpackVector(packed: string): Int8Array {
  const bytes = atob(packed);
  const vector = new Int8Array(bytes.length);
  for (let index = 0; index < bytes.length; index += 1) vector[index] = (bytes.charCodeAt(index) << 24) >> 24;
  return vector;
}

/** How alike two packed vectors are, from -1 to 1. Vectors of different lengths are never alike. */
export function likeness(a: Int8Array, b: Int8Array): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  for (let index = 0; index < a.length; index += 1) dot += (a[index] ?? 0) * (b[index] ?? 0);
  return dot / (127 * 127);
}
