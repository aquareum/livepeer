import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/** Which gateway the app opens: the one it runs itself, or one somewhere else. */
export type Where = "here" | "elsewhere";

/** What was chosen last. Someone who had the app before it could run a gateway stays with theirs. */
export function keptWhere(file: string, usedBefore: string): Where {
  try {
    return readFileSync(file, "utf8") === "elsewhere" ? "elsewhere" : "here";
  } catch {
    return existsSync(usedBefore) ? "elsewhere" : "here";
  }
}
/** The first time the app is opened, its folder isn't there yet. */
export function keepWhere(file: string, where: Where): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, where);
}
