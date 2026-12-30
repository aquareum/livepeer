import "server-only";

import type { InstancePart, InstanceUpdates } from "@livepeer/api-client";

import release from "../../../../release.config.json";
import { env } from "../env";

type Parts = Partial<Record<InstancePart, string>>;

/** The engine's address inside the Compose bundle, where its programs run beside the app. */
const BUNDLE_ENGINE = "http://engine:8080";
/** Changes to these alone are nothing an instance would run differently for. */
const BESIDE = /^(?:docs|brand|\.github|\.claude|apps\/(?:ios|android|example))\/|^[^/]+\.md$/;
/** GitHub lists no more files than this for a comparison, so a full list may leave some out. */
const FILES_LISTED = 300;

const partsIn = (json: string | undefined): Parts | null => {
  try {
    const parts: unknown = JSON.parse(json ?? "");
    return typeof parts === "object" && parts !== null ? (parts as Parts) : null;
  } catch {
    return null;
  }
};

/** Whether main has moved on from this commit, by asking GitHub. Only the commit is sent. */
async function newerThan(commit: string): Promise<InstanceUpdates["state"]> {
  try {
    const answer = await fetch(`https://api.github.com/repos/${release.org}/${release.repo}/compare/${commit}...main`, { headers: { Accept: "application/vnd.github+json", "User-Agent": "livepeer-instance" }, cache: "no-store", signal: AbortSignal.timeout(6000) });
    // A commit of someone's own, which GitHub has never seen.
    if (answer.status === 404) return "unknown";
    if (!answer.ok) throw new Error(`it answered ${answer.status}`);
    const { ahead_by: ahead, files = [] } = (await answer.json()) as { ahead_by: number; files?: Array<{ filename: string }> };
    return ahead === 0 || (files.length < FILES_LISTED && files.every(({ filename }) => BESIDE.test(filename))) ? "current" : "ready";
  } catch (cause) {
    console.error(`[updates] GitHub couldn't be asked: ${cause instanceof Error ? cause.message : "unknown error"}`);
    return "unreachable";
  }
}

/**
 * Whether a newer version is ready, and where it is started (docs/updates.md). An app that Railway builds from main was built
 * knowing the versions main asks for, so it compares them with those it was told are running and asks nobody. The Compose
 * bundle moves as one, so there it is the commit that is compared.
 */
export async function instanceUpdates(): Promise<InstanceUpdates> {
  if (env("LIVEPEER_BUNDLE") === "1") {
    const commit = env("APP_COMMIT") ?? "";
    return {
      by: "command",
      state: /^[0-9a-f]{40}$/.test(commit) ? await newerThan(commit) : "unknown",
      parts: [],
      follows: false,
      command: `git pull && ./livepeer upgrade${env("ENGINE_URL") === BUNDLE_ENGINE ? " --network" : ""}`,
    };
  }
  const [owner, name] = [env("RAILWAY_GIT_REPO_OWNER"), env("RAILWAY_GIT_REPO_NAME")];
  if (!owner || !name || env("RAILWAY_GIT_BRANCH") !== "main") return { by: "host", state: "unknown", parts: [], follows: false };
  const href = `https://github.com/${owner}/${name}/actions/workflows/live-update.yml`;
  const [running, newest] = [partsIn(env("RUNNING_PARTS")), partsIn(process.env.RELEASE_PARTS)];
  if (!running || !newest) return { by: "github", state: "unknown", parts: [], follows: true, href };
  const parts = (Object.keys(newest) as InstancePart[]).filter((part) => running[part] !== undefined && running[part] !== newest[part]);
  return { by: "github", state: parts.length > 0 ? "ready" : "current", parts, follows: true, href };
}
