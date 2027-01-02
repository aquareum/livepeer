import { opensSession, type HandedInput } from "./session";
import type { AsyncJobBody, SessionBody } from "../live/engine";
import type { JobOutcome } from "../operator/types";
import type { GenerationFailureCode, GenerationInput, GenerationRequest, GenerationState } from "../types";

/** Whose a generation is: the person who started it, and the workspace they were working in. */
export interface GenerationAccount {
  userId: string;
  workspaceId: string | null;
}

/** Whose balance a generation is paid from, and whose key its job is the engine's under: the workspace's, or with none the person's own. */
export const payerOf = ({ user_id, workspace_id }: Pick<GenerationRecord, "user_id" | "workspace_id">): string => workspace_id ?? user_id;

/**
 * Whether a generation is the person's own, in the account they are working in. What someone asks for in a workspace is
 * theirs to follow and nobody else's: the others see what it made once it is shared. Someone's own workspace has their id,
 * so what they made before there were workspaces, which names none, is in it.
 */
export const madeBy = ({ userId, workspaceId }: GenerationAccount, record: Pick<GenerationRecord, "user_id" | "workspace_id">): boolean => record.user_id === userId && payerOf(record) === (workspaceId ?? userId);

/** A generation as the instance keeps it. Times are ISO strings. */
export interface GenerationRecord {
  /** Also the job's `operation_ref`. */
  id: string;
  user_id: string;
  workspace_id: string | null;
  /** The API key that started it. Null: a signed-in person did. */
  api_key_id: string | null;
  app: string;
  /** Null until the engine has answered. */
  job_id: string | null;
  /** Exactly what was sent, so that sending it again is the same request. */
  submission: AsyncJobBody | SessionBody;
  profile: string;
  request: GenerationRequest;
  inputs: GenerationInput[];
  /** Where its inputs were handed over from, so that asking again is the same request. Short-lived addresses, taken off when it ends. Null: it was given none. */
  handed: HandedInput[] | null;
  state: GenerationState;
  failure_code: GenerationFailureCode | null;
  /** Whether a runner was paid. How much is the engine's to answer. */
  paid: boolean;
  media_id: string | null;
  result_expires_at: string | null;
  checked_at: string | null;
  collecting_until: string | null;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  /** When what a failed one cost is next looked at, to be given back. Null: nothing to look at. */
  settle_at: string | null;
  /** When what it cost was given back. */
  given_back_at: string | null;
  /** When to next tell the app that started it that it has ended, which waits until it has. Null: nobody to tell, or told, or given up. */
  notice_at: string | null;
  /** How many times telling it has failed. */
  notice_failures: number;
  /** Since when it waits in line without having been sent, because an update is going in. Null: it was sent. */
  held_at: string | null;
  /** When one that waited in line was sent. Null: it was sent as it was created, or still waits. */
  sent_at: string | null;
}

/** Whether it waits in line here, so the engine has never heard of it. */
export const inLine = (record: Pick<GenerationRecord, "held_at" | "state">): boolean => record.held_at !== null && record.state === "queued";
/** When it was sent to the engine. */
export const sentAt = (record: Pick<GenerationRecord, "sent_at" | "created_at">): string => record.sent_at ?? record.created_at;

export type GenerationChange = Partial<Omit<GenerationRecord, "id" | "user_id" | "workspace_id" | "api_key_id" | "app" | "submission" | "profile" | "request" | "inputs" | "created_at">>;

/** What became of adding one: it was, the account already has its limit open, or one with that id is there. */
export type Placed = "placed" | "full" | "taken";

/** Where generations are kept: Postgres in the instance, memory in tests. The rules are in the service over it. */
export interface GenerationStore {
  /**
   * Adds one unless its id is taken or the account already has `limit` open. Two asked at once never pass the
   * limit between them, and of two with one id only the first is added.
   */
  insert(record: GenerationRecord, limit: number): Promise<Placed>;
  get(id: string): Promise<GenerationRecord | null>;
  /** Someone's own generations in the account they are working in (`madeBy`), newest first. */
  list(account: GenerationAccount, filter: { open?: boolean; limit: number }): Promise<GenerationRecord[]>;
  /**
   * Changes one that hasn't ended, and answers with it as it now is. One that has ended is left alone, so a late answer can't undo
   * an end. One given a job has left the line.
   */
  change(id: string, change: GenerationChange): Promise<GenerationRecord | null>;
  /** Takes the result to copy until a moment, unless someone else has it or it has ended. */
  claim(id: string, now: Date, until: Date): Promise<boolean>;
  /**
   * Takes one out of the line to be sent or cancelled, by one caller only: the first of all, or of those not paid for by
   * `exceptPayers`, or the one with an `id`. Null when there is none.
   */
  takeFromLine(now: Date, which?: { id: string } | { exceptPayers: ReadonlyArray<string> }): Promise<GenerationRecord | null>;
  /** Puts back one that was taken and couldn't be sent, where it stood. One the engine has a job for by now is left. */
  putBackInLine(id: string): Promise<void>;
  /** Whether anything waits in line, across every account. */
  hasLine(): Promise<boolean>;
  /** Open ones whose session is still running `now` and that nobody has asked about since a moment, the longest unasked first. */
  unaskedSessions(now: Date, since: Date, limit: number): Promise<GenerationRecord[]>;
  /** Lets go of every result someone was copying. Only for a server that is the only one, before it answers anyone: whoever it was is gone. */
  letGoOfAll(): Promise<void>;
  /** Open ones that were sent and nobody has asked about since a moment, the longest unasked first. With `userIds`, only those accounts' own. */
  unattended(since: Date, limit: number, userIds?: ReadonlyArray<string>): Promise<GenerationRecord[]>;
  /**
   * Takes an account's ended ones that are due to be told of, the longest due first, each by one caller only until
   * `until`. One that ended before `endedSince` is left: its news is too old.
   */
  takeNotices(userId: string, input: { now: Date; until: Date; endedSince: Date; limit: number }): Promise<GenerationRecord[]>;
  /** Records what became of telling: when to try again, or null for never. */
  noticed(id: string, change: { notice_at: string | null; notice_failures: number }): Promise<void>;
  /** Failed ones whose cost is due a look, the longest due first. */
  toSettle(now: Date, limit: number): Promise<GenerationRecord[]>;
  /** Records the look: when to look again, or null for never, and when it was given back. */
  settle(id: string, change: { settle_at: string | null; given_back_at?: string }): Promise<void>;
  /** How many of a person's have been given back since a moment. */
  givenBackSince(userId: string, since: Date): Promise<number>;
  /** Removes failed ones that ended before a moment and have nothing left to look at. Answers with how many. */
  forgetFailed(before: Date): Promise<number>;
  /** How long an app's recent jobs took once started, in milliseconds: the middle one. Null with none. */
  typicalMs(app: string): Promise<number | null>;
  /** Removes one the engine has no job for, so nothing was started. Answers false when it has one by now. */
  discard(id: string): Promise<boolean>;
  /** Removes the one that became a library item, with the words it was asked for in, when the item is deleted. */
  deleteMade(mediaId: string): Promise<void>;
  /**
   * Removes what goes with a person's account: everything in their own workspace and in `workspaces`, which went with
   * them, and what they started elsewhere. The ones behind what they shared there, `left`, stay.
   */
  forget(userId: string, workspaces?: ReadonlyArray<string>, left?: ReadonlyArray<string>): Promise<number>;
  /** What became of an engine job, for the operator: never what was asked for, what was made or whose it is. */
  outcomeOf(jobId: string): Promise<JobOutcome | null>;
  /** Across every account: how many the engine has finished that aren't copied yet, the first to be dropped, and how many have been lost since a moment. */
  tally(lostSince: Date): Promise<{ to_collect: number; collect_by: string | null; lost: number }>;
  /**
   * Across every account: how many sent since then haven't ended, or how many of those hold a session. One whose end was
   * never seen stays open. Those in line aren't counted.
   */
  underWay(since: Date, only?: "sessions"): Promise<number>;
}

/** How many recent jobs "usually takes" is read from. */
export const TYPICAL_OF = 20;

export const middle = (values: ReadonlyArray<number>): number | null => (values.length === 0 ? null : ([...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)] ?? null));

const open = (record: GenerationRecord): boolean => record.state === "queued" || record.state === "running";

/** Generations held in memory, for tests. */
export function memoryGenerations(): GenerationStore {
  const rows = new Map<string, GenerationRecord>();
  const listed = (account: GenerationAccount): GenerationRecord[] => [...rows.values()].filter((row) => madeBy(account, row)).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return {
    async insert(record, limit) {
      if (rows.has(record.id)) return "taken";
      if (listed({ userId: record.user_id, workspaceId: record.workspace_id }).filter(open).length >= limit) return "full";
      rows.set(record.id, structuredClone(record));
      return "placed";
    },
    async get(id) {
      const row = rows.get(id);
      return row ? structuredClone(row) : null;
    },
    async list(account, filter) {
      return structuredClone(listed(account).filter((row) => !filter.open || open(row)).slice(0, filter.limit));
    },
    async change(id, change) {
      const row = rows.get(id);
      if (!row) return null;
      if (open(row)) Object.assign(row, change, change.job_id ? { held_at: null } : {});
      return structuredClone(row);
    },
    async claim(id, now, until) {
      const row = rows.get(id);
      if (!row || !open(row) || (row.collecting_until !== null && Date.parse(row.collecting_until) > now.getTime())) return false;
      row.collecting_until = until.toISOString();
      return true;
    },
    async takeFromLine(now, which) {
      const [next] = [...rows.values()]
        .filter((row) => inLine(row) && (!which || ("id" in which ? row.id === which.id : !which.exceptPayers.includes(payerOf(row)))))
        .sort((a, b) => (a.held_at ?? "").localeCompare(b.held_at ?? ""));
      if (!next) return null;
      Object.assign(next, { held_at: null, sent_at: now.toISOString(), checked_at: now.toISOString() });
      return structuredClone(next);
    },
    async putBackInLine(id) {
      const row = rows.get(id);
      if (row && open(row) && row.job_id === null) Object.assign(row, { held_at: row.created_at, sent_at: null });
    },
    async hasLine() {
      return [...rows.values()].some(inLine);
    },
    async unaskedSessions(now, since, limit) {
      const asked = (row: GenerationRecord): number => Date.parse(row.checked_at ?? sentAt(row));
      const runs = ({ submission, ...row }: GenerationRecord): boolean => opensSession(submission) && Date.parse(row.sent_at ?? row.created_at) + submission.max_duration_s * 1000 > now.getTime();
      return structuredClone([...rows.values()].filter((row) => open(row) && row.job_id !== null && runs(row) && asked(row) < since.getTime()).sort((a, b) => asked(a) - asked(b)).slice(0, limit));
    },
    async letGoOfAll() {
      for (const row of rows.values()) if (open(row)) row.collecting_until = null;
    },
    async unattended(since, limit, userIds) {
      const asked = (row: GenerationRecord): number => (row.checked_at === null ? 0 : Date.parse(row.checked_at));
      return structuredClone([...rows.values()].filter((row) => open(row) && !inLine(row) && asked(row) < since.getTime() && (!userIds || (row.workspace_id === null && userIds.includes(row.user_id)))).sort((a, b) => asked(a) - asked(b)).slice(0, limit));
    },
    async takeNotices(userId, { now, until, endedSince, limit }) {
      const due = (row: GenerationRecord): number => (row.notice_at === null ? Infinity : Date.parse(row.notice_at));
      const taken = [...rows.values()].filter((row) => row.user_id === userId && !open(row) && due(row) <= now.getTime() && Date.parse(row.ended_at ?? "") >= endedSince.getTime()).sort((a, b) => due(a) - due(b)).slice(0, limit);
      for (const row of taken) row.notice_at = until.toISOString();
      return structuredClone(taken);
    },
    async noticed(id, change) {
      const row = rows.get(id);
      if (row) Object.assign(row, change);
    },
    async toSettle(now, limit) {
      const due = (row: GenerationRecord): number => (row.settle_at === null ? Infinity : Date.parse(row.settle_at));
      return structuredClone([...rows.values()].filter((row) => row.state === "failed" && due(row) <= now.getTime()).sort((a, b) => due(a) - due(b)).slice(0, limit));
    },
    async settle(id, change) {
      const row = rows.get(id);
      if (row) Object.assign(row, change);
    },
    async givenBackSince(userId, since) {
      return [...rows.values()].filter((row) => row.user_id === userId && row.given_back_at !== null && Date.parse(row.given_back_at) >= since.getTime()).length;
    },
    async forgetFailed(before) {
      const old = [...rows.values()].filter((row) => row.state === "failed" && row.settle_at === null && row.ended_at !== null && Date.parse(row.ended_at) < before.getTime());
      for (const row of old) rows.delete(row.id);
      return old.length;
    },
    async typicalMs(app) {
      const took = [...rows.values()]
        .filter((row) => row.app === app && row.state === "succeeded" && row.started_at && row.ended_at)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, TYPICAL_OF)
        .map((row) => Date.parse(row.ended_at ?? "") - Date.parse(row.started_at ?? ""));
      return middle(took);
    },
    async discard(id) {
      return rows.get(id)?.job_id === null && rows.delete(id);
    },
    async deleteMade(mediaId) {
      for (const row of rows.values()) if (row.media_id === mediaId) rows.delete(row.id);
    },
    async forget(userId, workspaces = [], left = []) {
      const gone = [userId, ...workspaces];
      const own = [...rows.values()].filter((row) => gone.includes(payerOf(row)) || (row.user_id === userId && !(row.media_id !== null && left.includes(row.media_id))));
      for (const row of own) rows.delete(row.id);
      return own.length;
    },
    async outcomeOf(jobId) {
      const row = [...rows.values()].find((entry) => entry.job_id === jobId);
      return row ? { job_id: jobId, state: row.state, failure_code: row.failure_code, ended_at: row.ended_at, settle_at: row.settle_at, given_back_at: row.given_back_at } : null;
    },
    async tally(lostSince) {
      const waiting = [...rows.values()].filter((row) => open(row) && row.result_expires_at !== null).map((row) => row.result_expires_at as string);
      const lost = [...rows.values()].filter((row) => row.state === "failed" && row.failure_code === "result_lost" && row.ended_at !== null && Date.parse(row.ended_at) >= lostSince.getTime());
      return { to_collect: waiting.length, collect_by: waiting.sort()[0] ?? null, lost: lost.length };
    },
    async underWay(since, only) {
      return [...rows.values()].filter((row) => open(row) && !inLine(row) && Date.parse(sentAt(row)) >= since.getTime() && (!only || opensSession(row.submission))).length;
    },
  };
}
