import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/** Which gateway the app opens: the one it runs itself, for real or on sample data, or one somewhere else. */
export type Where = "real" | "sample" | "elsewhere";
const ALL: readonly Where[] = ["real", "sample", "elsewhere"];

/** What was chosen last. A new person starts on sample data. Someone who had the app before it could run a gateway stays with theirs. */
export function keptWhere(file: string, usedBefore: string): Where {
  try {
    const kept = readFileSync(file, "utf8");
    return ALL.find((one) => one === kept) ?? "sample";
  } catch {
    return existsSync(usedBefore) ? "elsewhere" : "sample";
  }
}
/** The first time the app is opened, its folder isn't there yet. */
export function keepWhere(file: string, where: Where): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, where);
}
