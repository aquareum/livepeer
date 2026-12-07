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

for (const [file, expected] of Object.entries(EMBEDDING_MODEL.files)) {
  const to = path.join(target, file);
  const held = await readFile(to).catch(() => null);
  if (held && sha256(held) === expected) {
    console.log(`have ${file}`);
    continue;
  }
  const response = await fetch(`${EMBEDDING_MODEL.source}/${file}`);
  if (!response.ok) throw new Error(`${file}: the model's source answered ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (sha256(bytes) !== expected) throw new Error(`${file}: checksum ${sha256(bytes)} is not the one recorded, ${expected}`);
  await mkdir(path.dirname(to), { recursive: true });
  await writeFile(to, bytes);
  console.log(`fetched ${file} (${Math.round(bytes.length / 1e5) / 10} MB)`);
}
