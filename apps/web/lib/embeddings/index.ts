import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";

import type { Embedder } from "@livepeer/api-client";
import { MemoryLimited } from "@livepeer/api-client/memory";

import { env } from "../env";
import { EMBEDDING_MODEL } from "./model";
import { tokenize, vocabularyFrom } from "./tokenizer";

/**
 * Vectors made by the instance itself (`docs/memory.md`, section 6a): a small sentence model run as WebAssembly
 * inside this process, with no GPU and no call to anyone. Loaded the first time a vector is asked for and kept.
 * Nothing it reads is stored or logged.
 */
type Embed = (texts: ReadonlyArray<string>) => Promise<number[][]>;

/** Where the model's files are: the folder named in the environment, the image's, or the one development fetches into. */
async function modelFolder(): Promise<string | null> {
  const named = env("EMBEDDING_MODEL_DIR");
  const places = [...(named ? [named] : []), path.join(process.cwd(), "models", EMBEDDING_MODEL.folder), path.join(process.cwd(), "apps/web/models", EMBEDDING_MODEL.folder)];
  for (const place of places) if (await readFile(path.join(place, "tokenizer.json")).then(() => true, () => false)) return place;
  return null;
}

async function load(): Promise<Embed | null> {
  const folder = await modelFolder();
  // An instance without the model's files makes no vectors, and devices search by keyword.
  if (!folder) return null;
  const ort = await import("onnxruntime-web");
  ort.env.wasm.numThreads = 1;
  const vocabulary = vocabularyFrom(JSON.parse(await readFile(path.join(folder, "tokenizer.json"), "utf8")));
  const session = await ort.InferenceSession.create(await readFile(path.join(folder, "onnx/model_quantized.onnx")), { executionProviders: ["wasm"] });
  return async (texts) => {
    const vectors: number[][] = [];
    // One text at a time: a run is a few milliseconds, and the server answers other requests between them.
    for (const text of texts) {
      const ids = tokenize(text, vocabulary, EMBEDDING_MODEL.maxTokens);
      const tensor = (values: number[]) => new ort.Tensor("int64", BigInt64Array.from(values, BigInt), [1, ids.length]);
      const answer = await session.run({ input_ids: tensor(ids), attention_mask: tensor(ids.map(() => 1)), token_type_ids: tensor(ids.map(() => 0)) });
      const hidden = answer.last_hidden_state;
      if (!hidden || hidden.dims[2] !== EMBEDDING_MODEL.dimensions) throw new Error("The embedding model answered in a shape other than its own.");
      // The sentence's vector is the mean of its tokens'. The API client scales it to unit length.
      const values = hidden.data as Float32Array;
      const vector = new Array<number>(EMBEDDING_MODEL.dimensions).fill(0);
      for (let token = 0; token < ids.length; token += 1) for (let place = 0; place < vector.length; place += 1) vector[place] = (vector[place] ?? 0) + (values[token * vector.length + place] ?? 0);
      vectors.push(vector);
      await new Promise((resolve) => setImmediate(resolve));
    }
    return vectors;
  };
}

let loading: Promise<Embed | null> | null = null;

/** The most texts one person may have turned into vectors in a minute. The work is the operator's CPU, and nobody is charged for it. */
export const EMBEDS_PER_MINUTE = 120;
const counts = new Map<string, { minute: number; count: number }>();

/** Counts texts against a person's limit for this minute, in this process's memory. False once they are over. */
export function allowEmbeds(who: string, texts: number, now: number = Date.now()): boolean {
  const minute = Math.floor(now / 60_000);
  if (counts.size > 5000) for (const [id, entry] of counts) if (entry.minute !== minute) counts.delete(id);
  const entry = counts.get(who);
  const count = (entry?.minute === minute ? entry.count : 0) + texts;
  counts.set(who, { minute, count });
  return count <= EMBEDS_PER_MINUTE;
}

/** The instance's embedder for one person, or null when the instance has no model. Held to that person's limit. */
export async function embedderFor(who: string): Promise<Embedder | null> {
  loading ??= load().catch((cause: unknown) => {
    // A model that won't load is tried again at the next request, and until then there are no vectors.
    loading = null;
    console.error("The embedding model didn't load.", cause instanceof Error ? cause.message : cause);
    return null;
  });
  const embed = await loading;
  if (!embed) return null;
  return {
    model: EMBEDDING_MODEL.name,
    dimensions: EMBEDDING_MODEL.dimensions,
    embed: async (texts) => {
      if (!allowEmbeds(who, texts.length)) throw new MemoryLimited("Too many texts in a minute. Wait a minute and try again.");
      return embed(texts);
    },
  };
}
