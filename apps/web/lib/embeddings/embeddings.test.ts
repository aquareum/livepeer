import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { createApiClient } from "@livepeer/api-client";
import { MemoryLimited, likeness, unpackVector } from "@livepeer/api-client/memory";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { EMBEDS_PER_MINUTE, allowEmbeds, embedderFor } from "./index";
import { EMBEDDING_MODEL } from "./model";
import { tokenize, vocabularyFrom } from "./tokenizer";

/** The model's files, fetched by `pnpm embeddings:fetch`. Without them the tests that need the model are skipped. */
const folder = path.join(import.meta.dirname, "../../models", EMBEDDING_MODEL.folder);
const fetched = existsSync(path.join(folder, "onnx/model_quantized.onnx"));
process.env.EMBEDDING_MODEL_DIR = folder;

/** What the model's own tokenizer and the reference runtime answer for these texts, recorded on 6 December 2026. */
const REFERENCE: ReadonlyArray<{ text: string; ids: number[]; first: number[] }> = [
  { text: "Prefers handheld shots in natural light.", ids: [101, 19233, 27291, 7171, 1999, 3019, 2422, 1012, 102], first: [0.0348, 0.0002, 0.0634, 0.02] },
  { text: "Usually goes for 9:16 because the work is for phones.", ids: [101, 2788, 3632, 2005, 1023, 1024, 2385, 2138, 1996, 2147, 2003, 2005, 11640, 1012, 102], first: [-0.0146, 0.0497, 0.0279, -0.0678] },
  { text: "Café à Zürich — naïve façade!", ids: [101, 7668, 1037, 10204, 1517, 15743, 8508, 999, 102], first: [0.0328, 0.1081, 0.0447, 0.003] },
  { text: "it's a re-shoot (v2), 50% slower…", ids: [101, 2009, 1005, 1055, 1037, 2128, 1011, 5607, 1006, 1058, 2475, 1007, 1010, 2753, 1003, 12430, 1529, 102], first: [0.0408, 0.0393, 0.0056, 0.0007] },
  { text: "Unvergesslichkeitsprüfung xqzzyv", ids: [101, 4895, 6299, 8449, 14540, 7033, 29501, 3215, 18098, 16093, 5575, 1060, 4160, 28753, 2615, 102], first: [-0.0549, 0.011, -0.0004, -0.0427] },
  { text: "", ids: [101, 102], first: [-0.0937, 0.0377, 0.0052, 0.0009] },
];

describe("the embedding model's tokenizer", () => {
  it.skipIf(!fetched)("cuts text into the pieces the reference tokenizer does", () => {
    const vocabulary = vocabularyFrom(JSON.parse(readFileSync(path.join(folder, "tokenizer.json"), "utf8")));
    for (const { text, ids } of REFERENCE) expect(tokenize(text, vocabulary, EMBEDDING_MODEL.maxTokens), text).toEqual(ids);
    // A long text is cut to what the model reads, and still ends with its end mark.
    const long = tokenize("lighthouse ".repeat(600), vocabulary, EMBEDDING_MODEL.maxTokens);
    expect(long).toHaveLength(EMBEDDING_MODEL.maxTokens);
    expect([long[0], long.at(-1)]).toEqual([101, 102]);
  });

  it("splits around punctuation, drops accents and marks a word it can't spell as unknown", () => {
    const vocabulary = vocabularyFrom({ model: { vocab: { "[UNK]": 0, "[CLS]": 1, "[SEP]": 2, cafe: 3, "!": 4, light: 5, "##house": 6, "##s": 7 } } });
    expect(tokenize("Café! LIGHTHOUSES lighthouze", vocabulary, 32)).toEqual([1, 3, 4, 5, 6, 7, 0, 2]);
    expect(() => vocabularyFrom({ model: { vocab: { a: 1 } } })).toThrow(/\[UNK\]/);
    expect(() => vocabularyFrom({})).toThrow(/no vocabulary/);
  });
});

describe("vectors made by the instance", () => {
  it.skipIf(!fetched)("makes the vectors the reference runtime makes", async () => {
    const embedder = await embedderFor("usr_reference");
    expect(embedder).toMatchObject({ model: EMBEDDING_MODEL.name, dimensions: 384 });
    const made = await embedder!.embed(REFERENCE.map((entry) => entry.text));
    for (const [index, { text, first }] of REFERENCE.entries()) {
      const vector = made[index]!;
      const length = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
      expect(vector.slice(0, 4).map((value) => Number((value / length).toFixed(3))), text).toEqual(first.map((value) => Number(value.toFixed(3))));
    }
  });

  it.skipIf(!fetched)("finds a memory said in other words, and leaves an unrelated message under the floor", async () => {
    const client = createApiClient({ env: {}, embedder: () => embedderFor("usr_recall") });
    const kept = ["Prefers handheld shots in natural light.", "Is working on a series about a lighthouse keeper called Maren.", "Usually goes for 9:16 because the work is for phones.", "Dislikes lens flare and heavy colour grading.", "Likes slow tracking shots over fast cuts.", "Is working on an advert for a ceramic mug brand called Kiln.", "Likes a muted palette with one warm accent."];
    // None of these shares a keyword with the memory it should find.
    const asked: ReadonlyArray<[string, number]> = [["Film it on a shaky camera outdoors in daylight", 0], ["The coffee cup commercial", 5], ["Keep the colours quiet and desaturated", 6], ["The story of the man who tends the beacon by the sea", 1]];
    const unrelated = ["What is the capital of Peru?", "How do I reset my password?", "Another one like last time", "Thanks, that's great"];
    const memories = (await client.embedTexts(kept)).data;
    expect(memories).toMatchObject({ model: EMBEDDING_MODEL.name, dimensions: 384 });
    const scores = async (text: string) => {
      const [vector] = (await client.embedTexts([text])).data.vectors;
      return memories.vectors.map((memory) => likeness(unpackVector(vector!), unpackVector(memory)));
    };
    for (const [text, expected] of asked) {
      const found = await scores(text);
      expect(found.indexOf(Math.max(...found)), text).toBe(expected);
      expect(found[expected], text).toBeGreaterThan(0.25);
    }
    for (const text of unrelated) expect(Math.max(...(await scores(text))), text).toBeLessThan(0.25);
    // Asked for nothing, it names the model and runs nothing.
    expect((await client.embedTexts([])).data).toEqual({ model: EMBEDDING_MODEL.name, dimensions: 384, vectors: [] });
  });

  it("answers that it has no model when the files aren't there, so devices search by keyword", async () => {
    vi.resetModules();
    vi.spyOn(process, "cwd").mockReturnValue("/nowhere");
    process.env.EMBEDDING_MODEL_DIR = "/nowhere/at/all";
    const fresh = await import("./index");
    expect(await fresh.embedderFor("usr_none")).toBeNull();
    const client = createApiClient({ env: {}, embedder: () => fresh.embedderFor("usr_none") });
    expect(await client.embedTexts(["handheld"])).toEqual({ data: { model: null, dimensions: 0, vectors: [] }, source: "live" });
    process.env.EMBEDDING_MODEL_DIR = folder;
    vi.restoreAllMocks();
  });

  it("holds each person to a number of texts a minute, and counts each person apart", async () => {
    const at = Date.UTC(2026, 11, 6, 12, 0, 0);
    expect(allowEmbeds("usr_a", EMBEDS_PER_MINUTE, at)).toBe(true);
    expect(allowEmbeds("usr_a", 1, at + 1000)).toBe(false);
    expect(allowEmbeds("usr_b", 16, at + 1000)).toBe(true);
    // The next minute starts again.
    expect(allowEmbeds("usr_a", 16, at + 61_000)).toBe(true);
  });

  it.skipIf(!fetched)("refuses a person over their limit before the model runs", async () => {
    const embedder = await embedderFor("usr_greedy");
    for (let sent = 0; sent < EMBEDS_PER_MINUTE; sent += 16) allowEmbeds("usr_greedy", 16);
    await expect(embedder!.embed(["one more"])).rejects.toBeInstanceOf(MemoryLimited);
  });
});
