import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { EMBEDDING_MODEL } from "../lib/embeddings/model.ts";

/**
 * Fetches the embedding model into `apps/web/models/`, or the folder given, and checks every file against its
 * recorded checksum. Run when the image is built, and once by hand in development (`pnpm embeddings:fetch`).
 * A file already there with the right checksum is left alone.
 */
const target = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, "../models"), EMBEDDING_MODEL.folder);
const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

/** How long to wait before each new try, in seconds. One refusal would otherwise end a build that takes minutes. */
const WAITS = [5, 15, 45, 90];

/** One file from the source. It limits how often a shared address may ask (429), and that passes in a minute or two. */
async function download(file: string): Promise<Uint8Array> {
  for (let tries = 0; ; tries += 1) {
    let problem: string;
    try {
      const response = await fetch(`${EMBEDDING_MODEL.source}/${file}`);
      if (response.ok) return new Uint8Array(await response.arrayBuffer());
      problem = `the model's source answered ${response.status}`;
      if (response.status < 500 && response.status !== 429) throw new Error(`${file}: ${problem}`, { cause: "final" });
    } catch (error) {
      if (error instanceof Error && error.cause === "final") throw error;
      problem = `the model's source couldn't be reached (${error instanceof Error ? error.message : String(error)})`;
    }
    const wait = WAITS[tries];
    if (wait === undefined) throw new Error(`${file}: ${problem}. Try again in a few minutes`);
    console.log(`${file}: ${problem}. Trying again in ${wait} seconds`);
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
  }
}

for (const [file, expected] of Object.entries(EMBEDDING_MODEL.files)) {
  const to = path.join(target, file);
  const held = await readFile(to).catch(() => null);
  if (held && sha256(held) === expected) {
    console.log(`have ${file}`);
    continue;
  }
  const bytes = await download(file);
  if (sha256(bytes) !== expected) throw new Error(`${file}: checksum ${sha256(bytes)} is not the one recorded, ${expected}`);
  await mkdir(path.dirname(to), { recursive: true });
  await writeFile(to, bytes);
  console.log(`fetched ${file} (${Math.round(bytes.length / 1e5) / 10} MB)`);
}
