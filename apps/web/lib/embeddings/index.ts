import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { Worker } from "node:worker_threads";

import type { Embedder } from "@livepeer/api-client";
import { MemoryLimited } from "@livepeer/api-client/memory";

import { env } from "../env";
import { EMBEDDING_MODEL } from "./model";
import { tokenize, vocabularyFrom } from "./tokenizer";

/**
 * Vectors made by the instance itself (`docs/memory.md`, section 6a): a small sentence model run as WebAssembly
 * in a thread of this process, with no GPU and no call to anyone. Started the first time a vector is asked for
 * and kept. Nothing it reads is stored or logged.
 */
type Embed = (texts: ReadonlyArray<string>) => Promise<number[][]>;
type Answer = { ready: true } | { id: number; vector: Float32Array } | { id: number; error: string };

const here = (file: string) => readFile(file).then(() => true, () => false);

/** Where the model's files are: the folder named in the environment, the image's, or the one development fetches into. */
async function modelFolder(): Promise<string | null> {
  const named = env("EMBEDDING_MODEL_DIR");
  // The bundler is told to leave these paths alone, here and below: followed, they pull whole folders into the build.
  const root = /* turbopackIgnore: true */ process.cwd();
  const places = [...(named ? [named] : []), path.join(/* turbopackIgnore: true */ root, "models", EMBEDDING_MODEL.folder), path.join(/* turbopackIgnore: true */ root, "apps/web/models", EMBEDDING_MODEL.folder)];
  for (const place of places) if (await here(path.join(place, "tokenizer.json"))) return place;
  return null;
}

/** The thread's own file. It is started by path, so it sits beside the app and not inside its bundle. */
async function workerFile(): Promise<string> {
  const root = /* turbopackIgnore: true */ process.cwd();
  for (const place of [path.join(/* turbopackIgnore: true */ root, "lib/embeddings/worker.mjs"), path.join(/* turbopackIgnore: true */ root, "apps/web/lib/embeddings/worker.mjs")]) if (await here(place)) return place;
  throw new Error("The embedding model's thread has no file to start from.");
}

async function load(): Promise<Embed | null> {
  const folder = await modelFolder();
  // An instance without the model's files makes no vectors, and devices search by keyword.
  if (!folder) return null;
  const vocabulary = vocabularyFrom(JSON.parse(await readFile(path.join(folder, "tokenizer.json"), "utf8")));
  // Built this way and not with `new Worker(file)`, which the bundler follows into every file under the app.
  const worker: Worker = Reflect.construct(Worker, [await workerFile(), { workerData: { model: path.join(folder, "onnx/model_quantized.onnx"), dimensions: EMBEDDING_MODEL.dimensions } }]);
  // The thread doesn't keep the process alive by itself.
  worker.unref();
  const waiting = new Map<number, { resolve: (vector: number[]) => void; reject: (cause: Error) => void }>();
  let asked = 0;
  await new Promise<void>((resolve, reject) => {
    const stopped = (cause: Error) => {
      // A thread that stops answers nobody: whoever is waiting is told, and the next request starts another.
      loading = null;
      for (const one of waiting.values()) one.reject(cause);
      waiting.clear();
      reject(cause);
    };
    worker.on("error", stopped);
    worker.on("exit", () => stopped(new Error("The embedding model's thread stopped.")));
    worker.on("message", (answer: Answer) => {
      if ("ready" in answer) return resolve();
      const one = waiting.get(answer.id);
      waiting.delete(answer.id);
      if ("error" in answer) one?.reject(new Error(answer.error));
      else one?.resolve(Array.from(answer.vector));
    });
  });
  // Texts are run one after another in the thread, in the order they were asked for.
  return (texts) =>
    Promise.all(
      texts.map(
        (text) =>
          new Promise<number[]>((resolve, reject) => {
            asked += 1;
            waiting.set(asked, { resolve, reject });
            worker.postMessage({ id: asked, ids: tokenize(text, vocabulary, EMBEDDING_MODEL.maxTokens) });
          }),
      ),
    );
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
