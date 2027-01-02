import { FIRST_LOOK_MS, type CostedJobs, type CustomerJob } from "./customer-jobs";
import type { MemberUsage, UsageEntry, UsageSummary } from "./provider/types";

/**
 * Who in a workspace started each of its jobs (`docs/workspaces.md`, section 11.11). The engine records a job against the
 * account that pays, which is the workspace, and no further (R10), so who it was is kept here beside a copy of the
 * engine's final figure. What someone may spend in a month is held against it, and nothing else is: the balance is the
 * provider's. It is apart from the generations, whose rows go when a result is deleted.
 */
export interface WorkspaceJob extends Omit<CustomerJob, "account_id" | "customer"> {
  workspace_id: string;
  /** Who started it. Null: an API key of the workspace's own did. */
  user_id: string | null;
  key_id: string | null;
  /** What it was quoted at, in credits, which stands until the engine's figure is final. None for what has no price first. */
  credits: number;
}

/** What is added up, and how: from a moment, at so many credits for each dollar the network was paid. */
export interface Counted {
  since: Date;
  creditsPerUsd: number;
}

/** What someone has used of the most they may spend, in credits. */
export interface MemberSpend {
  /** Null: no limit. */
  limit: number | null;
  spent: number;
}

export type JobReserved = { room: true } | { room: false; limit: number; left: number };

export interface WorkspaceJobStore extends CostedJobs {
  /**
   * Counts a job about to start, if what its person may spend has room for it. Two at once never both take the last of it,
   * and the same one again is counted once. Someone who isn't in the workspace has no room.
   */
  reserve(job: WorkspaceJob, counted: Counted): Promise<JobReserved>;
  /** Counts a job with no price first, which has started. */
  add(job: WorkspaceJob): Promise<void>;
  /** Someone's limit and what they have spent since. Null when they aren't in the workspace. */
  spend(workspaceId: string, userId: string, counted: Counted): Promise<MemberSpend | null>;
  /** The most someone may spend in a calendar month. Null takes it away. */
  setLimit(workspaceId: string, userId: string, credits: number | null): Promise<void>;
  /** Everyone's limits in a workspace, by who has one. */
  limits(workspaceId: string): Promise<Record<string, number>>;
  /** What each person and each key has used, the most first. */
  byMember(workspaceId: string, creditsPerUsd: number): Promise<MemberUsage[]>;
  /** One person's own usage in a workspace, with their latest jobs. */
  usageOf(workspaceId: string, userId: string, creditsPerUsd: number, limit: number): Promise<{ summary: UsageSummary; entries: UsageEntry[] }>;
  /** Which of the engine's jobs someone started. */
  startedBy(userId: string, jobIds: ReadonlyArray<string>): Promise<Set<string>>;
  /** Forgets who someone was: their jobs stay in the workspace's totals, under nobody. */
  forget(userId: string): Promise<void>;
}

/** The first moment of this month, in UTC, which is when limits start again. */
export const monthStart = (now = Date.now()): Date => new Date(`${new Date(now).toISOString().slice(0, 7)}-01T00:00:00.000Z`);

/** A job as it is first kept. */
export const startedIn = (job: Pick<WorkspaceJob, "id" | "job_id" | "workspace_id" | "user_id" | "key_id" | "app" | "credits">, now = Date.now()): WorkspaceJob => ({ ...job, created_at: new Date(now).toISOString(), cost_usd: null, failed_usd: 0, check_at: new Date(now + FIRST_LOOK_MS).toISOString() });

/** Kept in memory, for tests. `people` is who is in each workspace. */
export function memoryWorkspaceJobs(people: Record<string, ReadonlyArray<string>>): WorkspaceJobStore {
  const rows = new Map<string, WorkspaceJob>();
  const limits = new Map<string, number>();
  const at = (workspaceId: string, userId: string) => JSON.stringify([workspaceId, userId]);
  const inside = (workspaceId: string, userId: string) => people[workspaceId]?.includes(userId) ?? false;
  const credits = (row: WorkspaceJob, perUsd: number) => (row.cost_usd === null ? row.credits : row.cost_usd * perUsd);
  const sum = (list: WorkspaceJob[], perUsd: number) => Number(list.reduce((total, row) => total + credits(row, perUsd), 0).toFixed(4));
  const counts = (row: WorkspaceJob) => row.cost_usd !== 0;
  const spent = (workspaceId: string, userId: string, { since, creditsPerUsd }: Counted, except?: string) =>
    sum([...rows.values()].filter((row) => row.workspace_id === workspaceId && row.user_id === userId && row.id !== except && Date.parse(row.created_at) >= since.getTime()), creditsPerUsd);
  return {
    async reserve(job, counted) {
      if (job.user_id !== null) {
        if (!inside(job.workspace_id, job.user_id)) return { room: false, limit: 0, left: 0 };
        const limit = limits.get(at(job.workspace_id, job.user_id));
        if (limit !== undefined && !rows.has(job.id)) {
          const left = limit - spent(job.workspace_id, job.user_id, counted);
          if (job.credits > left) return { room: false, limit, left: Math.max(0, left) };
        }
      }
      if (!rows.has(job.id)) rows.set(job.id, { ...job });
      return { room: true };
    },
    async add(job) {
      if (!rows.has(job.id)) rows.set(job.id, { ...job });
    },
    async spend(workspaceId, userId, counted) {
      return inside(workspaceId, userId) ? { limit: limits.get(at(workspaceId, userId)) ?? null, spent: spent(workspaceId, userId, counted) } : null;
    },
    async setLimit(workspaceId, userId, most) {
      if (!inside(workspaceId, userId)) throw new Error("No such member.");
      if (most === null) limits.delete(at(workspaceId, userId));
      else limits.set(at(workspaceId, userId), most);
    },
    limits: async (workspaceId) => Object.fromEntries((people[workspaceId] ?? []).flatMap((id) => (limits.has(at(workspaceId, id)) ? [[id, limits.get(at(workspaceId, id))!]] : []))),
    async byMember(workspaceId, perUsd) {
      const groups = new Map<string, WorkspaceJob[]>();
      for (const row of rows.values()) if (row.workspace_id === workspaceId && counts(row)) groups.set(at(row.user_id ?? "", row.key_id ?? ""), [...(groups.get(at(row.user_id ?? "", row.key_id ?? "")) ?? []), row]);
      return [...groups.values()]
        .map((list): MemberUsage => ({ member_id: list[0]!.user_id, key_id: list[0]!.user_id === null ? list[0]!.key_id : null, credits: sum(list, perUsd), jobs: list.length, last_used_at: list.map((row) => row.created_at).sort().at(-1)! }))
        .sort((a, b) => b.credits - a.credits);
    },
    async usageOf(workspaceId, userId, perUsd, limit) {
      const own = [...rows.values()].filter((row) => row.workspace_id === workspaceId && row.user_id === userId && counts(row)).sort((a, b) => b.created_at.localeCompare(a.created_at));
      const apps = [...new Set(own.map((row) => row.app))];
      return {
        summary: {
          credits: sum(own, perUsd),
          wholesale: { amount: own.reduce((total, row) => total + (row.cost_usd ?? 0), 0).toFixed(6), currency: "USD" },
          jobs: own.length,
          by_app: apps.map((app) => own.filter((row) => row.app === app)).map((list) => ({ app: list[0]!.app, credits: sum(list, perUsd), jobs: list.length })).sort((a, b) => b.credits - a.credits),
        },
        entries: own.slice(0, limit).map((row) => jobEntry(row, perUsd)),
      };
    },
    startedBy: async (userId, jobIds) => new Set([...rows.values()].flatMap((row) => (row.user_id === userId && row.job_id && jobIds.includes(row.job_id) ? [row.job_id] : []))),
    async forget(userId) {
      for (const row of rows.values()) if (row.user_id === userId) row.user_id = null;
    },
    due: async (now, limit) => [...rows.values()].filter(({ check_at }) => check_at !== null && Date.parse(check_at) <= now.getTime()).sort((a, b) => (a.check_at ?? "").localeCompare(b.check_at ?? "")).slice(0, limit),
    async change(id, change) {
      const row = rows.get(id);
      if (row) Object.assign(row, change);
    },
    async remove(id) {
      rows.delete(id);
    },
  };
}

/** A job as an entry of its person's usage. */
export const jobEntry = (job: WorkspaceJob, creditsPerUsd: number): UsageEntry => ({
  id: job.id,
  user_id: job.workspace_id,
  member_id: job.user_id,
  key_id: job.user_id === null ? job.key_id : null,
  app: job.app,
  wholesale: { amount: (job.cost_usd ?? 0).toFixed(6), currency: "USD" },
  credits: Number((job.cost_usd === null ? job.credits : job.cost_usd * creditsPerUsd).toFixed(4)),
  status: job.cost_usd === null ? "pending" : job.failed_usd >= job.cost_usd ? "failed_after_payment" : "delivered",
  created_at: job.created_at,
});
