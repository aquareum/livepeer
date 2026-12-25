import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { expect, it } from "vitest";

/**
 * Studio is built as another team would build it: what it knows and does goes through the public API. It may share how
 * things look and the API's types, and nothing that reads or changes data. If it needs more, the public API needs it.
 */
const ROOT = path.resolve(import.meta.dirname, "..");
const SHARED = new Set(["@livepeer/ui", "@livepeer/ui/styles.css", "@livepeer/user-app", "@livepeer/user-app/studio-mediums", "@livepeer/user-app/privacy"]);
const files = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) return [];
    const at = path.join(folder, entry.name);
    return entry.isDirectory() ? files(at) : /\.(tsx?|css)$/.test(entry.name) && entry.name !== "next-env.d.ts" ? [at] : [];
  });

it("takes only looks and types from the rest of the repository", () => {
  const taken = files(ROOT).flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(/(import type [^;]*?from|from|import|import\()\s*["']([^"']+)["']/g)].map(([, how = "", name = ""]) => ({ file: path.relative(ROOT, file), name, typesOnly: how.startsWith("import type"), at: name.startsWith(".") ? path.resolve(path.dirname(file), name) : null })),
  );
  expect(taken.length).toBeGreaterThan(20);
  const allowed = ({ name, typesOnly, at }: (typeof taken)[number]) =>
    at !== null ? at.startsWith(`${ROOT}${path.sep}`) : !name.startsWith("@livepeer/") || SHARED.has(name) || (name.split("/")[1] === "api-client" && typesOnly);
  expect(taken.filter((one) => !allowed(one))).toEqual([]);
});
