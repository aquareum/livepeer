import { readFile } from "node:fs/promises";
import path from "node:path";

import release from "../../../release.config.json";

/** Where the code is. */
export const REPOSITORY = `https://github.com/${release.org}/${release.repo}`;

/** The guide a person follows, as it is read in the repository. */
export const SETUP_BY_HAND = `${REPOSITORY}/blob/main/docs/getting-started.md`;

const FOLDER = "skills/set-up-livepeer";

/**
 * The repository's own set-up skill, for an agent that has only this address: it says where the repository is, and its
 * links to other files lead there.
 */
export async function setupGuide(): Promise<string> {
  const skill = await readFile(path.join(process.cwd(), "../..", FOLDER, "SKILL.md"), "utf8");
  const files = `https://raw.githubusercontent.com/${release.org}/${release.repo}/main/`;
  return skill
    .replace(/\]\((\.\.?\/[^)]+)\)/g, (_, link: string) => `](${new URL(link, `${files}${FOLDER}/`)})`)
    .replace(/^# .+$/m, (title) => `${title}\n\nThe repository is ${REPOSITORY}. Clone it from there in step 3.`);
}
