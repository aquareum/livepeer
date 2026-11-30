import type { AsyncJobBody } from "../live/engine";
import type { GenerationFailureCode, GenerationInput, GenerationRequest, GenerationState } from "../types";

/** Whose a generation is: the person who started it, and the workspace they were working in. */
export interface GenerationAccount {
  userId: string;
  workspaceId: string | null;
}

/** A generation as the instance keeps it. Times are ISO strings. */
export interface GenerationRecord {
  /** Also the job's `operation_ref`. */
  id: string;
  user_id: string;
  workspace_id: string | null;
  app: string;
  /** Null until the engine has answered. */
  job_id: string | null;
  /** Exactly what was sent, so that sending it again is the same request. */
  submission: AsyncJobBody;
  profile: string;
  request: GenerationRequest;
  inputs: GenerationInput[];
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
}

export type GenerationChange = Partial<Omit<GenerationRecord, "id" | "user_id" | "workspace_id" | "app" | "submission" | "profile" | "request" | "inputs" | "created_at">>;

/** Where generations are kept: Postgres in the instance, memory in tests. The rules are in the service over it. */
export interface GenerationStore {
  /** Adds one unless the account already has `limit` open. Two asked at once never pass the limit between them. */
  insert(record: GenerationRecord, limit: number): Promise<boolean>;
  get(id: string): Promise<GenerationRecord | null>;
  /** An account's generations, newest first: a workspace's, or with none the person's own. */
  list(account: GenerationAccount, filter: { open?: boolean; limit: number }): Promise<GenerationRecord[]>;
  /** Changes one that hasn't ended, and answers with it as it now is. One that has ended is left alone, so a late answer can't undo an end. */
  change(id: string, change: GenerationChange): Promise<GenerationRecord | null>;
  /** Takes the result to copy until a moment, unless someone else has it or it has ended. */
  claim(id: string, now: Date, until: Date): Promise<boolean>;
  /** How long an app's recent jobs took once started, in milliseconds: the middle one. Null with none. */
  typicalMs(app: string): Promise<number | null>;
  delete(id: string): Promise<void>;
  /** Removes the one that became a library item, with the words it was asked for in, when the item is deleted. */
  deleteMade(mediaId: string): Promise<void>;
  /** Removes a person's own generations. A workspace's stay. */
  forget(userId: string): Promise<number>;
}

/** How many recent jobs "usually takes" is read from. */
export const TYPICAL_OF = 20;

export const middle = (values: ReadonlyArray<number>): number | null => (values.length === 0 ? null : ([...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)] ?? null));

const open = (record: GenerationRecord): boolean => record.state === "queued" || record.state === "running";

/** Generations held in memory, for tests. */
export function memoryGenerations(): GenerationStore {
  const rows = new Map<string, GenerationRecord>();
  const owns = (account: GenerationAccount, row: GenerationRecord): boolean => (account.workspaceId ? row.workspace_id === account.workspaceId : row.workspace_id === null && row.user_id === account.userId);
  const listed = (account: GenerationAccount): GenerationRecord[] => [...rows.values()].filter((row) => owns(account, row)).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return {
    async insert(record, limit) {
      if (listed({ userId: record.user_id, workspaceId: record.workspace_id }).filter(open).length >= limit) return false;
      rows.set(record.id, structuredClone(record));
      return true;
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
      if (open(row)) Object.assign(row, change);
      return structuredClone(row);
    },
    async claim(id, now, until) {
      const row = rows.get(id);
      if (!row || !open(row) || (row.collecting_until !== null && Date.parse(row.collecting_until) > now.getTime())) return false;
      row.collecting_until = until.toISOString();
      return true;
    },
    async typicalMs(app) {
      const took = [...rows.values()]
        .filter((row) => row.app === app && row.state === "succeeded" && row.started_at && row.ended_at)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, TYPICAL_OF)
        .map((row) => Date.parse(row.ended_at ?? "") - Date.parse(row.started_at ?? ""));
      return middle(took);
    },
    async delete(id) {
      rows.delete(id);
    },
    async deleteMade(mediaId) {
      for (const row of rows.values()) if (row.media_id === mediaId) rows.delete(row.id);
    },
    async forget(userId) {
      const own = [...rows.values()].filter((row) => row.user_id === userId && row.workspace_id === null);
      for (const row of own) rows.delete(row.id);
      return own.length;
    },
  };
}
