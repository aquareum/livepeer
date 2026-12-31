import "server-only";

import type { InstancePart, InstanceUpdates, UpdateDesk, UpdateProgress } from "@livepeer/api-client";

import release from "../../../../release.config.json";
import { mockMode } from "../auth/secret";
import { env } from "../env";
import { countBeingMade } from "./count";
import { askForUpdate, callOffUpdate, helperThere, lastUpdate } from "./install";
import { sampleUpdates } from "./sample";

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

const GITHUB = `https://api.github.com/repos/${release.org}/${release.repo}`;
/** GitHub answers sixty questions an hour from one address, and System asks each time it is opened. */
const ANSWER_FOR_MS = 10 * 60_000;
const answers = new Map<string, { at: number; answer: unknown }>();

/** What GitHub says, or null where there is no such thing. */
async function github(path: string): Promise<unknown> {
  const kept = answers.get(path);
  if (kept && Date.now() - kept.at < ANSWER_FOR_MS) return kept.answer;
  const answer = await fetch(`${GITHUB}${path}`, { headers: { Accept: "application/vnd.github+json", "User-Agent": "livepeer-instance" }, cache: "no-store", signal: AbortSignal.timeout(6000) });
  if (!answer.ok && answer.status !== 404) throw new Error(`it answered ${answer.status}`);
  const said: unknown = answer.ok ? await answer.json() : null;
  answers.set(path, { at: Date.now(), answer: said });
  return said;
}
/** For the tests, which each start with nothing known. */
export const forgetAnswers = (): void => answers.clear();

/**
 * Whether there is something newer than this commit, by asking GitHub. Only the commit is sent. With releases it is the newest
 * one that counts. Before the first there is only main.
 */
async function newerThan(commit: string): Promise<Pick<InstanceUpdates, "state" | "next" | "notes">> {
  try {
    const latest = (await github("/releases/latest")) as { tag_name: string; html_url: string } | null;
    const version = /^v(\d+\.\d+\.\d+)$/.exec(latest?.tag_name ?? "")?.[1];
    const compared = (await github(`/compare/${commit}...${version ? `v${version}` : "main"}`)) as { ahead_by: number; files?: Array<{ filename: string }> } | null;
    // A commit of someone's own, which GitHub has never seen.
    if (!compared) return { state: "unknown" };
    const { ahead_by: ahead, files = [] } = compared;
    if (ahead === 0) return { state: "current" };
    if (version && latest) return { state: "ready", next: version, notes: latest.html_url };
    return { state: files.length < FILES_LISTED && files.every(({ filename }) => BESIDE.test(filename)) ? "current" : "ready" };
  } catch (cause) {
    console.error(`[updates] GitHub couldn't be asked: ${cause instanceof Error ? cause.message : "unknown error"}`);
    return { state: "unreachable" };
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
    const unknown: Awaited<ReturnType<typeof newerThan>> = { state: "unknown" };
    const [found, there, install] = await Promise.all([/^[0-9a-f]{40}$/.test(commit) ? newerThan(commit) : unknown, helperThere(), lastUpdate()]);
    const byHand = `git pull && ./livepeer upgrade${env("ENGINE_URL") === BUNDLE_ENGINE ? " --network" : ""}`;
    return {
      by: there && (found.next || install) ? "helper" : "command",
      ...found,
      parts: [],
      follows: false,
      version: release.version,
      install,
      // Before the first release there is no version for `update` to move to.
      command: found.next ? "./livepeer update" : byHand,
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

/** Whether this instance only imitates updates: one on sample data that isn't a real bundle on someone's server. */
const sampled = () => mockMode() && env("LIVEPEER_BUNDLE") !== "1";

/** Where updates are read and asked for. `mayChange` is for a client whose caller was checked for it. */
export function updateDesk(mayChange: boolean): UpdateDesk {
  if (sampled()) return mayChange ? sampleUpdates : { read: sampleUpdates.read, making: sampleUpdates.making };
  const reads: UpdateDesk = { read: instanceUpdates, making: async () => (await countBeingMade()).long };
  if (!mayChange) return reads;
  return {
    ...reads,
    async install(version, wait) {
      const { by, next } = await instanceUpdates();
      if (by !== "helper") throw new Error("The helper on the server isn't answering, so nothing was started.");
      if (next !== version) throw new Error("That isn't the newest version any more. Reload the page to see what is.");
      return askForUpdate(version, wait);
    },
    cancel: callOffUpdate,
  };
}

/** The update under way or just ended, asking nobody but the instance. */
export const updateStanding = async (): Promise<UpdateProgress | null> => (sampled() ? ((await sampleUpdates.read()).install ?? null) : lastUpdate());
