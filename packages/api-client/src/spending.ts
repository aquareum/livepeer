/**
 * What an agent or an API key may spend, and what it has: a limit for a calendar month and one for a day, both in UTC,
 * in credits. It is a count and not a ledger. What a person has, and what a job cost, are the payment provider's.
 */

/** The most one may spend in a month and in a day. Null: no limit. */
export interface SpendingLimits {
  limitCredits: number | null;
  dailyLimitCredits: number | null;
}

/** The most a limit can be, in credits. */
export const MAX_SPENDING_LIMIT = 1_000_000_000;

/** The least of some limits, where null is none. */
export const least = (...limits: ReadonlyArray<number | null>): number | null => limits.reduce((a, b) => (a === null ? b : b === null ? a : Math.min(a, b)), null);

/** What a person changes of them. One left out stays as it is, and null takes it away. */
export type LimitChange = Partial<SpendingLimits>;

/** Whether there is a limit of either kind. */
export const hasLimit = ({ limitCredits, dailyLimitCredits }: SpendingLimits): boolean => limitCredits !== null || dailyLimitCredits !== null;

/**
 * Room for one thing about to be made. `added` is false when a request under the same reference was already counted.
 * Without room, it says which limit it would pass: the month's when it would pass both, since that lasts longer.
 */
export type Reserved = { room: true; added: boolean } | { room: false; period: "day" | "month"; limit: number; left: number };

/** Where the count is kept, by the id of what spends. Each is one statement, or one that others wait for. */
export interface SpendingStore {
  /** Counts something about to start, if both limits have room for it. Two at once never both take the last of it. */
  /** `most` is a limit for the month from outside, beside the one the store has. The lower holds. */
  reserve(input: { id: string; ref: string; credits: number; month: string; day: string; at: string; most?: number | null }): Promise<Reserved>;
  /** What was started under a reference, and what it counts for now. */
  count(input: { id: string; ref: string; generationId: string; credits: number; at: string }): Promise<void>;
  /** Whether something was already started under a reference. */
  counted(id: string, ref: string): Promise<boolean>;
  /** Stops counting something that never started. */
  release(id: string, ref: string): Promise<void>;
  /** What something took, once that is known. */
  settle(id: string, generationId: string, credits: number): Promise<void>;
  /** What each has counted since a moment, by its id. */
  spentSince(ids: string[], since: string): Promise<Map<string, number>>;
}

export interface Spending {
  reserve(id: string, ref: string, credits: number): Promise<Reserved>;
  count(id: string, ref: string, generationId: string, credits: number): Promise<void>;
  counted(id: string, ref: string): Promise<boolean>;
  release(id: string, ref: string): Promise<void>;
  settle(id: string, generationId: string, credits: number): Promise<void>;
  thisMonth(id: string): Promise<number>;
  today(id: string): Promise<number>;
  /** Both, for a list of them. */
  of(ids: string[]): Promise<(id: string) => { spent_credits: number; spent_today_credits: number }>;
}

const DAY_MS = 86_400_000;

/** The count over a store, by this moment's month and day. `most` is what all it counts for may spend in a month, whatever limit each has. */
export function spendingOver(store: SpendingStore, now: () => number = Date.now, most: () => Promise<number | null> = async () => null): Spending {
  const at = () => new Date(now()).toISOString();
  const month = () => `${at().slice(0, 7)}-01T00:00:00.000Z`;
  const day = () => new Date(Math.floor(now() / DAY_MS) * DAY_MS).toISOString();
  const since = async (id: string, start: string) => (await store.spentSince([id], start)).get(id) ?? 0;
  return {
    reserve: async (id, ref, credits) => store.reserve({ id, ref, credits, month: month(), day: day(), at: at(), most: await most() }),
    count: (id, ref, generationId, credits) => store.count({ id, ref, generationId, credits, at: at() }),
    counted: (id, ref) => store.counted(id, ref),
    release: (id, ref) => store.release(id, ref),
    settle: (id, generationId, credits) => store.settle(id, generationId, credits),
    thisMonth: (id) => since(id, month()),
    today: (id) => since(id, day()),
    async of(ids) {
      const [spent, today] = await Promise.all([store.spentSince(ids, month()), store.spentSince(ids, day())]);
      return (id) => ({ spent_credits: spent.get(id) ?? 0, spent_today_credits: today.get(id) ?? 0 });
    },
  };
}

/** Keeps the count in memory: tests and sample data. `limitsOf` answers null for an id that is gone. */
export function memorySpendingStore(limitsOf: (id: string) => SpendingLimits | null): SpendingStore {
  const rows: Array<{ id: string; ref: string; generationId: string | null; credits: number; at: string }> = [];
  const find = (id: string, ref: string) => rows.find((row) => row.id === id && row.ref === ref);
  const total = (id: string, since: string, except?: string) => rows.filter((row) => row.id === id && row.at >= since && row.ref !== except).reduce((sum, row) => sum + row.credits, 0);
  return {
    async reserve({ id, ref, credits, month, day, at, most = null }) {
      const limits = limitsOf(id);
      if (!limits) return { room: false, period: "month", limit: 0, left: 0 };
      const already = find(id, ref);
      if (already?.generationId) return { room: true, added: false };
      for (const [period, limit, since] of [["month", least(limits.limitCredits, most), month], ["day", limits.dailyLimitCredits, day]] as const) {
        if (limit === null) continue;
        const spent = total(id, since, ref);
        if (spent + credits > limit) return { room: false, period, limit, left: Math.max(0, limit - spent) };
      }
      if (already) Object.assign(already, { credits, at });
      else rows.push({ id, ref, generationId: null, credits, at });
      return { room: true, added: !already };
    },
    async count({ id, ref, generationId, credits, at }) {
      const already = find(id, ref);
      if (already) Object.assign(already, { generationId, credits });
      else rows.push({ id, ref, generationId, credits, at });
    },
    counted: async (id, ref) => Boolean(find(id, ref)?.generationId),
    async release(id, ref) {
      const index = rows.findIndex((row) => row.id === id && row.ref === ref && row.generationId === null);
      if (index >= 0) rows.splice(index, 1);
    },
    async settle(id, generationId, credits) {
      for (const row of rows) if (row.id === id && row.generationId === generationId) row.credits = credits;
    },
    spentSince: async (ids, since) => new Map(ids.map((id) => [id, total(id, since)])),
  };
}
