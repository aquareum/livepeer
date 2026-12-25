import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { expect, it } from "vitest";

/**
 * This app is here to find out what it is like to build on Livepeer from outside, so it may use nothing from inside:
 * no package of this repository's, and no file above its own folder. If it needs something, the public API needs it.
 */
const ROOT = path.resolve(import.meta.dirname, "..");
const files = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) return [];
    const at = path.join(folder, entry.name);
    return entry.isDirectory() ? files(at) : /\.(tsx?|css)$/.test(entry.name) && entry.name !== "next-env.d.ts" ? [at] : [];
  });

it("uses nothing from the rest of the repository", () => {
  const imported = files(ROOT).flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(/(?:from|import|import\()\s*["']([^"']+)["']/g)].map(([, name = ""]) => ({ file: path.relative(ROOT, file), name, at: name.startsWith(".") ? path.resolve(path.dirname(file), name) : null })),
  );
  expect(imported.length).toBeGreaterThan(20);
  expect(imported.filter(({ name, at }) => name.startsWith("@livepeer/") || (at !== null && !at.startsWith(`${ROOT}${path.sep}`)))).toEqual([]);
  const { dependencies, devDependencies } = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")) as Record<string, Record<string, string>>;
  expect(Object.entries({ ...dependencies, ...devDependencies }).filter(([name, version]) => name.startsWith("@livepeer/") || version.startsWith("workspace:"))).toEqual([]);
});
