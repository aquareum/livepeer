import { existsSync, readFileSync, writeFileSync } from "node:fs";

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
export const keepWhere = (file: string, where: Where): void => writeFileSync(file, where);
