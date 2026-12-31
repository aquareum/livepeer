// Tags the version release.config.json names and writes its notes (.github/workflows/release.yml). It waits for CI on the same
// commit first, since an instance installs whatever is tagged.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const gh = (...args) => execFileSync("gh", ["api", ...args], { encoding: "utf8" });
const has = (path) => {
  try {
    gh(path);
    return true;
  } catch (error) {
    if (String(error.stderr).includes("404")) return false;
    throw error;
  }
};

/** What the required checks say of a commit: `passed`, `failed` or `waiting`. */
export function standing(runs, required = ["check"]) {
  const states = required.map((name) => runs.filter((run) => run.name === name).sort((a, b) => b.id - a.id)[0]);
  if (states.some((run) => run?.status === "completed" && run.conclusion !== "success")) return "failed";
  return states.every((run) => run?.conclusion === "success") ? "passed" : "waiting";
}

/** Whether a commit is the one that names a new version. The same file holds the engine's pin, which changes on its own. */
export const names = (now, before) => JSON.parse(now).version !== JSON.parse(before).version;

async function main() {
  const { REPO: repo, GITHUB_SHA: sha } = process.env;
  const { version } = JSON.parse(readFileSync("release.config.json", "utf8"));
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`release.config.json's version isn't a version: ${version}`);
  const tag = `v${version}`;
  if (!names(readFileSync("release.config.json", "utf8"), execFileSync("git", ["show", "HEAD^:release.config.json"], { encoding: "utf8" }))) return console.log(`The version is still ${version}. Nothing to publish.`);
  if (has(`repos/${repo}/releases/tags/${tag}`)) return console.log(`${tag} is already published. Nothing to do.`);
  for (let left = 80; ; left--) {
    const state = standing(JSON.parse(gh(`repos/${repo}/commits/${sha}/check-runs?per_page=100`)).check_runs);
    if (state === "passed") break;
    if (state === "failed") throw new Error(`The checks on ${sha} failed, so ${tag} wasn't published.`);
    if (left === 0) throw new Error(`The checks on ${sha} didn't finish in time. Run this again once they have.`);
    await new Promise((resolve) => setTimeout(resolve, 30_000));
  }
  gh(`repos/${repo}/releases`, "-f", `tag_name=${tag}`, "-f", `target_commitish=${sha}`, "-f", `name=${version}`, "-F", "generate_release_notes=true");
  console.log(`Published ${tag}.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
