import { MAX_SPENDING_LIMIT } from "./spending";
import { shared } from "./mock/shared";
import { monthStart, type MemberSpend, type WorkspaceJobStore } from "./workspace-jobs";
import type { MarkupRule, PaymentProvider } from "./provider/types";

/** Someone's limit for a calendar month, and what they have spent of it since the month began. Both in credits. */
export interface MemberLimit {
  credits: number;
  spent: number;
}

export interface MemberLimits {
  /** Null when they aren't in the workspace. */
  of(workspaceId: string, userId: string): Promise<MemberSpend | null>;
  /** Everyone who has one, by their id. */
  all(workspaceId: string): Promise<Record<string, MemberLimit>>;
  /** Null takes it away. */
  set(workspaceId: string, userId: string, credits: number | null): Promise<void>;
}

/** A limit as it is kept: a whole number of credits, or null for none. */
export function memberLimit(credits: number | null): number | null {
  if (credits === null || (Number.isInteger(credits) && credits >= 1 && credits <= MAX_SPENDING_LIMIT)) return credits;
  throw new Error("That limit isn’t an amount.");
}

/** How many sample jobs are added up for one person. */
const SAMPLES = 10_000;

/** What each person may spend in a workspace: kept with the instance's own record of who started what, or beside the sample data. */
export function memberLimits(jobs: WorkspaceJobStore | null, provider: PaymentProvider, pricing: MarkupRule, creditsPerUsd: number): MemberLimits {
  if (jobs) {
    const counted = () => ({ since: monthStart(), creditsPerUsd });
    return {
      of: (workspaceId, userId) => jobs.spend(workspaceId, userId, counted()),
      all: async (workspaceId) => {
        const limits = Object.entries(await jobs.limits(workspaceId));
        const spends = await Promise.all(limits.map(([userId]) => jobs.spend(workspaceId, userId, counted())));
        return Object.fromEntries(limits.map(([userId, credits], index) => [userId, { credits, spent: spends[index]?.spent ?? 0 }]));
      },
      set: (workspaceId, userId, credits) => jobs.setLimit(workspaceId, userId, credits),
    };
  }
  const kept = shared("workspace.limits", () => new Map([[key("wsp_northlight", "usr_demo_priya"), 5_000], [key("wsp_company", "usr_demo_priya"), 10_000]]));
  const spent = async (workspaceId: string, userId: string): Promise<number> => {
    const since = monthStart().toISOString();
    const entries = await provider.usage.listUsage({ userId: workspaceId, memberId: userId, pricing, limit: SAMPLES });
    return entries.reduce((sum, entry) => sum + (entry.created_at >= since ? entry.credits : 0), 0);
  };
  const isIn = async (workspaceId: string, userId: string) => (await provider.workspaces.listMembers(workspaceId)).some((member) => member.user_id === userId);
  return {
    of: async (workspaceId, userId) => ((await isIn(workspaceId, userId)) ? { limit: kept.get(key(workspaceId, userId)) ?? null, spent: await spent(workspaceId, userId) } : null),
    all: async (workspaceId) => {
      const limited = (await provider.workspaces.listMembers(workspaceId)).flatMap(({ user_id: id }) => {
        const credits = kept.get(key(workspaceId, id));
        return credits === undefined ? [] : [{ id, credits }];
      });
      return Object.fromEntries(await Promise.all(limited.map(async ({ id, credits }) => [id, { credits, spent: await spent(workspaceId, id) }] as const)));
    },
    set: async (workspaceId, userId, credits) => {
      if (!(await isIn(workspaceId, userId))) throw new Error("No such member.");
      if (credits === null) kept.delete(key(workspaceId, userId));
      else kept.set(key(workspaceId, userId), credits);
    },
  };
}

const key = (workspaceId: string, userId: string): string => JSON.stringify([workspaceId, userId]);
