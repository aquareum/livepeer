import type { FoundLine } from "../types";
import type { RestartableProgram, ServerLog, ServerProgram } from "./types";

/**
 * What went wrong, out of what the instance's own programs wrote (`docs/server-logs.md`). Everything shown from a log
 * passes through `cleaned` first.
 */

/** What is told about restarting each. The engine's is only offered while nothing is being made. */
export const RESTARTS: Record<RestartableProgram, string> = {
  engine: "Nothing new can be made until it’s back.",
  discovery: "Videos being made carry on.",
};
export const isRestartable = (program: string): program is RestartableProgram => Object.hasOwn(RESTARTS, program);

/** Why the engine isn't restarted now. */
export const underWayWords = (making: number): string => `${making === 1 ? "One job is" : `${making} jobs are`} being made, and a restart would lose ${making === 1 ? "it" : "them"}. Try again once ${making === 1 ? "it finishes" : "they finish"}.`;

const HIDDEN = "[hidden]";
const TEXT_MAX = 300;
/** Lines shown for one thing that went wrong, newest first. */
const LINES_SHOWN = 3;

/**
 * A line without what it should never have held: keys, passwords, email addresses, prompts, and the rest of an address
 * after its host, where a provider's key often is.
 */
export function cleaned(text: string): string {
  const plain = text
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b\[[0-9;]*[A-Za-z]/g, "")
    .replace(/[\u0000-\u001f]+/g, " ")
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)(?:[^\s/"']*@)?([^\s/?#"'<>)\],]+)([^\s"'<>)\],]*)/gi, (_, scheme: string, host: string, rest: string) => `${scheme}${host}${rest.replace(/[/?#.:;]+$/, "") ? "/…" : ""}`)
    .replace(/[^\s@"'<>=:,(]+@[^\s@"'<>,)]+\.[a-z]{2,}/gi, "[email]")
    .replace(/(["']?\b(?:prompt|messages|negative_prompt)\b["']?\s*[:=]).*$/i, `$1 ${HIDDEN}`)
    .replace(/\b(bearer|basic)\s+[^\s"',]+/gi, `$1 ${HIDDEN}`)
    .replace(/(["']?[\w-]*(?:key|token|secret|passw(?:or)?d|passphrase|authorization|cookie|mnemonic|credential)s?["']?\s*[:=]\s*)(?!\s*\[hidden\])(?:"[^"]*"|'[^']*'|(?:bearer|basic)\s+\[hidden\]|[^\s,;}]+)/gi, `$1${HIDDEN}`)
    .replace(/\beyJ[\w-]+\.[\w-]+(?:\.[\w-]*)?/g, HIDDEN)
    .replace(/\b[a-z]{2,6}(?:_(?:test|live))?_[A-Za-z0-9_-]{12,}/g, (word) => (/\d|[A-Z]/.test(word) ? HIDDEN : word))
    .replace(/\b(?:0x)?[0-9a-f]{40,}\b/gi, HIDDEN)
    .replace(/[A-Za-z0-9+/_-]{40,}={0,2}/g, (word) => (/\d/.test(word) && /[A-Za-z]/.test(word) ? HIDDEN : word))
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > TEXT_MAX ? `${plain.slice(0, TEXT_MAX - 1)}…` : plain;
}

/** What the engine's own events mean, by the names its reference gives them. The rest are shown as they were written. */
const KNOWN: Record<string, string> = {
  "discovery.failed": "The engine couldn’t read the list of GPU operators",
  "signer.not_ready": "The engine couldn’t reach the program that signs payments",
  "runner.signer_error": "A payment to a GPU operator couldn’t be signed",
  "payments.allowance_failed": "The engine couldn’t read a budget",
  "payments.allocation_allowance_unread": "The engine couldn’t read a budget",
  "costs.sync_failed": "The engine couldn’t read what jobs cost",
  "costs.follow_up_failed": "The engine couldn’t read what jobs cost",
  "auth.jwks_unavailable": "The engine couldn’t check people’s sign-ins",
  "http.engine_error": "The engine failed to answer a request",
  "http.listener_not_bound": "The engine couldn’t start, because its address is in use",
  "jobs.queue_expired": "Jobs waited too long and were given up",
  "jobs.async_failed": "A job failed because of an error in the engine",
  "jobs.async_step_failed": "The engine couldn’t look at the jobs that are waiting",
  "jobs.async_end_failed": "The engine couldn’t record how a job ended",
  "jobs.close_failed": "The engine couldn’t record how a job ended",
  "jobs.stream_finish_failed": "The engine couldn’t record how a job ended",
  "jobs.slot_release_failed": "The engine is holding a place for a job that has ended",
  "sessions.stop_failed": "The engine couldn’t tell a GPU operator to stop",
  "sessions.stop_refused": "A GPU operator refused to stop",
};
/**
 * The list of GPU operators asks each of them again every half minute, and writes this each time one doesn't answer, with
 * its place in the list (`source_index`, from 0) and what kind of failure it was.
 */
const UNANSWERED = /^discovery refresh failed\b/i;
const WHY_UNANSWERED: Record<string, string> = {
  timeout: "It takes too long to answer",
  dns: "Its address can’t be found",
};

/** The operator a line is about, by its place in the list. Null: the list isn't known, or has no such place. */
function operatorAt(place: unknown, operators: ReadonlyArray<string> | undefined): string | null {
  const address = /^\d+$/.test(String(place)) ? operators?.[Number(place)] : undefined;
  if (!address) return null;
  try {
    return new URL(address).hostname;
  } catch {
    return null;
  }
}
/** Written as warnings, and nothing anyone need do anything about. */
const ORDINARY = new Set(["discovery.inventory_skipped", "sessions.address_in_memory", "sessions.recovered", "jobs.recovered", "jobs.finish_missed", "costs.usage_redelivered", "sessions.held_by_keepalive"]);

const WRONG = /^(?:warn|warning|error|err|critical|fatal|panic)$/i;
const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** Fields that say when and where a line was written, not what happened. */
const ABOUT_THE_LINE = new Set(["time", "ts", "timestamp", "level", "logger", "caller", "event", "message", "msg", "service", "version"]);
/** The rest of what a line says, for one that gives no reason under a name we know. Only for a log that holds nothing about people. */
const theRest = (fields: Record<string, unknown>): string =>
  Object.entries(fields)
    .filter(([name, value]) => !ABOUT_THE_LINE.has(name.toLowerCase()) && (typeof value === "string" || typeof value === "number") && value !== "" && !/\.go:\d+$/.test(String(value)))
    // In quotes where it has spaces, so that `cleaned` hides all of what a key or a password is.
    .map(([name, value]) => `${name}=${/\s/.test(String(value)) ? JSON.stringify(value) : value}`)
    .join(", ");

interface Entry {
  wrong: boolean;
  event: string | null;
  text: string;
  fields: Record<string, unknown>;
}

/** One line as it was written: a line of JSON, `level=error msg="…"`, or plain words. */
function entryOf(program: ServerProgram, line: ServerLog["lines"][number]): Entry | null {
  const more = (fields: Record<string, unknown>): string => (program === "discovery" ? theRest(fields) : "");
  const raw = line.text.trim();
  if (raw.startsWith("{")) {
    try {
      const fields = JSON.parse(raw) as Record<string, unknown>;
      const said = text(fields.message) || text(fields.msg);
      const why = [fields.error, fields.err, fields.detail, fields.reason, fields.code].map(text).find((each) => each && !said.includes(each)) ?? (text(fields.exception).trim().split("\n").at(-1) || more(fields));
      const event = text(fields.event) || null;
      return { wrong: WRONG.test(text(fields.level)), event, text: [said || event || "", why].filter(Boolean).join(": "), fields };
    } catch {
      // A line cut short, or one that only looks like it. It is read as words.
    }
  }
  const level = /\blevel=(\w+)/i.exec(raw)?.[1];
  if (level) {
    const fields = Object.fromEntries([...raw.matchAll(/(?<=^|\s)([\w.-]+)=(?:"((?:[^"\\]|\\.)*)"|(\S+))/g)].map(([, name = "", quoted, bare]) => [name, quoted ?? bare ?? ""]));
    const field = (name: string) => fields[name] ?? "";
    return { wrong: WRONG.test(level), event: null, text: [field("msg"), field("error") || field("err") || (field("msg") && more(fields))].filter(Boolean).join(": ") || raw, fields };
  }
  // More of the line before it: where in a program something happened.
  if (/^(?:at |\^|\||File "|Traceback)/.test(raw)) return null;
  return { wrong: line.error ?? /\b(?:error|fatal|panic|exception|failed|failure)\b/i.test(raw), event: null, text: raw.replace(/^[^\p{L}\p{N}["'(<{]+/u, "").replace(/^\[[\w -]+\]\s*/, ""), fields: {} };
}

export interface Trouble {
  program: ServerProgram;
  /** What it means, in words of our own. Null: it isn't one we know, so only its own words say what it is. */
  means: string | null;
  /** For a GPU operator that doesn't answer: who it is, if that is known, why, and how many are asked. Nothing here is broken, and a restart wouldn't help. */
  unanswered: { operator: string | null; why: string | null; of: number | null } | null;
  /** What was written, cleaned. */
  text: string;
  count: number;
  first: string;
  last: string;
  lines: FoundLine[];
}

/** The same thing however often it happened: without the ids, amounts and times that differ. */
const alike = (written: string): string => written.toLowerCase().replace(/[0-9a-f]{8,}(?:-[0-9a-f]{4,})*|\d+(?:\.\d+)?/g, "#");

/** What went wrong since then, the same thing once: the most recent first, and GPU operators that don't answer after the rest. */
export function troublesIn(logs: ReadonlyArray<ServerLog>, since = 0): Trouble[] {
  const found = new Map<string, Trouble>();
  for (const { program, lines, operators } of logs) {
    for (const line of lines) {
      if (Date.parse(line.at) < since) continue;
      const entry = entryOf(program, line);
      if (!entry?.wrong || !entry.text || (entry.event && ORDINARY.has(entry.event))) continue;
      const written = cleaned(entry.text);
      const place = entry.fields.source_index;
      const operator = operatorAt(place, operators);
      const unanswered = program === "discovery" && UNANSWERED.test(entry.text) ? { operator, why: WHY_UNANSWERED[text(entry.fields.error_kind)] ?? null, of: operators?.length || null } : null;
      const means = unanswered ? `${operator ?? "A GPU operator"} isn’t answering` : (entry.event && KNOWN[entry.event]) || null;
      const key = `${program} ${unanswered ? `unanswered ${String(place)}` : (means ?? entry.event ?? alike(written))}`;
      const before = found.get(key);
      // The same words again say nothing more: only the last time they were written is shown.
      const shown = [{ at: line.at, text: written }, ...(before?.lines ?? []).filter((each) => each.text !== written)].slice(0, LINES_SHOWN);
      found.set(key, { program, means, unanswered, text: written, count: (before?.count ?? 0) + 1, first: before?.first ?? line.at, last: line.at, lines: shown });
    }
  }
  return [...found.values()].sort((a, b) => Number(Boolean(a.unanswered)) - Number(Boolean(b.unanswered)) || b.last.localeCompare(a.last));
}

/** A log on sample data, with the end of it a moment ago. */
export function mockServerLogs(now = Date.now()): ServerLog[] {
  const at = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  const engine = (minutes: number, level: string, event: string, message: string, more: Record<string, unknown> = {}) => ({ at: at(minutes), text: JSON.stringify({ ts: at(minutes), level, logger: "livepeer_builder", message, event, ...more }) });
  const started = at(60 * 26);
  return [
    {
      program: "console",
      state: "read",
      started_at: started,
      lines: [{ at: at(60 * 26), text: "Ready in 412ms" }, { at: at(95), text: "[key-notices] a notice wasn’t taken: https://hooks.example.com/in/8f2c answered 503", error: true }],
    },
    {
      program: "engine",
      state: "read",
      started_at: started,
      lines: [
        engine(60 * 26, "info", "engine.started", "engine started"),
        ...[31, 29, 26, 21, 17, 12, 7, 2].map((minutes) => engine(minutes, "warning", "discovery.failed", "discovery refresh failed", { code: "discovery_unreachable", error: "connect timeout after 5s" })),
      ],
    },
    { program: "discovery", state: "read", started_at: started, lines: [{ at: at(60 * 26), text: 'level=INFO msg="listening" addr=:8939' }] },
  ];
}
