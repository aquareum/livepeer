import "server-only";

import type { RestartOutcome, RestartableProgram, ServerLog, ServerProgram } from "@livepeer/api-client";

import { env } from "../env";
import { writeTicket } from "./ticket";

/** Where each program's helper answers, on the network only this instance's programs share. */
const HELPERS = { engine: "ENGINE_LOG_URL", discovery: "DISCOVERY_LOG_URL" } as const satisfies Record<RestartableProgram, string>;
/** The most a helper sends: a megabyte of lines, each written as JSON. */
const LARGEST = 8 << 20;

const none = (program: ServerProgram, state: "off" | "silent"): ServerLog => ({ program, state, started_at: null, lines: [] });

/** What this server and Studio wrote, which `start.mjs` keeps. Nothing keeps it in development. */
function ownLog(): ServerLog {
  const kept = (globalThis as { livepeerLog?: { startedAt: string; lines: ServerLog["lines"] } }).livepeerLog;
  return kept ? { program: "console", state: "read", started_at: kept.startedAt, lines: [...kept.lines] } : none("console", "off");
}

async function helperLog(program: RestartableProgram): Promise<ServerLog> {
  const url = env(HELPERS[program]);
  if (!url) return none(program, "off");
  try {
    const answer = await fetch(new URL("/log", url), { headers: { Authorization: `Bearer ${writeTicket(program, "log")}` }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) });
    if (!answer.ok || Number(answer.headers.get("content-length") ?? 0) > LARGEST) throw new Error(`it answered ${answer.status}`);
    const { started_at, lines } = (await answer.json()) as { started_at: string; lines: Array<{ at: string; text: string }> };
    // Only what is expected of it is taken: a program is not a part of this one.
    const read = lines.filter(({ at, text }) => typeof text === "string" && !Number.isNaN(Date.parse(at))).map(({ at, text }) => ({ at: new Date(at).toISOString(), text }));
    return { program, state: "read", started_at, lines: read, ...(program === "discovery" ? { operators: (env("GPU_OPERATORS") ?? "").split(",").filter(Boolean) } : {}) };
  } catch (cause) {
    console.error(`[server-logs] ${program} couldn't be read: ${cause instanceof Error ? cause.message : "unknown error"}`);
    return none(program, "silent");
  }
}

/** The end of what each of the instance's programs wrote. Callers must have checked that whoever asks is an Owner. */
export async function serverLogs(): Promise<ServerLog[]> {
  return [ownLog(), ...(await Promise.all([helperLog("engine"), helperLog("discovery")]))];
}

/** A helper gives its program 45 seconds to stop before it makes it. */
const RESTART_MS = 65_000;

/** The programs with a helper beside them. */
export const restartable = (): RestartableProgram[] => (Object.keys(HELPERS) as RestartableProgram[]).filter((program) => Boolean(env(HELPERS[program])));

/** Starts a program again, and answers once it is running. Callers must have checked that whoever asks is an Owner, and that nothing is lost by it. */
export async function restart(program: RestartableProgram): Promise<RestartOutcome> {
  const url = env(HELPERS[program]);
  if (!url) return "silent";
  try {
    const answer = await fetch(new URL("/restart", url), { method: "POST", headers: { Authorization: `Bearer ${writeTicket(program, "restart")}` }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(RESTART_MS) });
    if (answer.status === 429) return "too_soon";
    if (!answer.ok) throw new Error(`it answered ${answer.status}`);
    return "restarted";
  } catch (cause) {
    console.error(`[server-logs] ${program} couldn't be restarted: ${cause instanceof Error ? cause.message : "unknown error"}`);
    return "silent";
  }
}
