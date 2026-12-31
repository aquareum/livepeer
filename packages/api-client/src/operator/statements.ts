/**
 * Monthly statements: what there was to pay for jobs with when a month began, what was added, what was spent and what
 * was left. Spending is the engine's own record. What was added is told from the fund's total, which the instance
 * writes down whenever it has changed, since no provider says when money came in.
 *
 * Every amount is in whole cents, and is the difference between two totals that were rounded once. So a month always
 * adds up, starts with what the one before ended with, and reads the same however many months are read with it.
 */

/** What a fund held in all when the instance looked, spent or not. Written down when it isn't what it was. */
export interface FundingReading {
  grant_id: string;
  seen_at: string;
  funded_usd: number;
  /** How much ETH the rise was, where that is known. */
  eth: string | null;
}

export interface MoneyAdded {
  at: string;
  cents: number;
  eth: string | null;
}

export interface StatementMonth {
  /** The month, as "2026-11". */
  month: string;
  /** Still under way, so it has no file yet. */
  open: boolean;
  spent_cents: number;
  jobs: number;
  /** Null for a month that began before the instance kept a record of money coming in. */
  start_cents: number | null;
  added_cents: number | null;
  /** Null for a month that had ended by then. */
  left_cents: number | null;
}

export interface StatementLine {
  id: string;
  name: string;
  jobs: number;
  cents: number;
}

export interface Statement extends StatementMonth {
  /** The first moment of the month and of the next one, in UTC. */
  starts_at: string;
  ends_at: string;
  additions: MoneyAdded[];
  failed: { jobs: number; cents: number };
  /** What jobs that haven't ended have cost, which is in none of the other figures. */
  pending_cents: number;
  by_model: StatementLine[];
  by_account: StatementLine[];
}

/** Everything spent, and every job that ended, from the beginning until a moment. */
export interface SpentUntil {
  usd: number;
  jobs: number;
}

/** The last costs of a month come in a little after it has ended. */
const SETTLES_MS = 60 * 60_000;
/** A new engine's fund is made with a cent in it, and that is nothing anyone added. */
const NOTHING_USD = 0.01;

const cents = (usd: number): number => Math.round(usd * 100 + 1e-7);

/** The first moment of a month and of the next, in UTC. Null for what isn't a month. */
export function monthWindow(month: string): { start: Date; end: Date } | null {
  const [, year, number] = /^(20\d{2})-(0[1-9]|1[0-2])$/.exec(month) ?? [];
  if (!year || !number) return null;
  return { start: new Date(Date.UTC(Number(year), Number(number) - 1, 1)), end: new Date(Date.UTC(Number(year), Number(number), 1)) };
}

export const monthAt = (at: Date): string => at.toISOString().slice(0, 7);

/** This month and the ones before it, newest first. */
export const lastMonths = (count: number, now: Date): string[] => Array.from({ length: count }, (_, index) => monthAt(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - index, 1))));

/** Whether a month has no statement to download yet. */
export const isOpen = (month: string, now: Date): boolean => {
  const window = monthWindow(month);
  return !window || now.getTime() < window.end.getTime() + SETTLES_MS;
};

export interface MoneyRecord {
  /** From when what was added is known, in milliseconds. Before any month where it always was; null where nothing is. */
  since: number | null;
  /** What there was at the first look. */
  first_usd: number;
  additions: Array<{ at: string; usd: number; eth: string | null }>;
}

/** What came in and when. A fund first seen after the others was made since, so all it had came in with it. */
export function moneyAdded(readings: ReadonlyArray<FundingReading>): MoneyRecord {
  const inOrder = [...readings].sort((a, b) => a.seen_at.localeCompare(b.seen_at) || a.funded_usd - b.funded_usd);
  const begun = inOrder[0]?.seen_at;
  if (begun === undefined) return { since: null, first_usd: 0, additions: [] };
  const held = new Map<string, number>();
  const additions: MoneyRecord["additions"] = [];
  let first = 0;
  for (const { grant_id: grant, seen_at: at, funded_usd: usd, eth } of inOrder) {
    const before = held.get(grant);
    if (before === undefined && at === begun) first += usd;
    else if (usd > (before ?? 0)) additions.push({ at, usd: usd - (before ?? 0), eth });
    held.set(grant, Math.max(usd, before ?? 0));
  }
  return { since: first <= NOTHING_USD ? 0 : Date.parse(begun), first_usd: first, additions };
}

/** One month's figures, from what had been spent when it began and when it ended. */
export function statementMonth(month: string, from: SpentUntil, to: SpentUntil, record: MoneyRecord, now: Date): StatementMonth {
  const window = monthWindow(month);
  if (!window) throw new Error("That isn't a month.");
  const [start, end] = [window.start.getTime(), window.end.getTime()];
  const known = (at: number) => record.since !== null && at >= record.since;
  const fundedBy = (at: number) => cents(record.first_usd + record.additions.reduce((sum, entry) => sum + (Date.parse(entry.at) < at ? entry.usd : 0), 0));
  const whole = known(start);
  return {
    month,
    open: isOpen(month, now),
    spent_cents: cents(to.usd) - cents(from.usd),
    jobs: Math.max(0, to.jobs - from.jobs),
    start_cents: whole ? fundedBy(start) - cents(from.usd) : null,
    added_cents: whole ? fundedBy(end) - fundedBy(start) : null,
    left_cents: known(end) ? fundedBy(end) - cents(to.usd) : null,
  };
}

/** What came in during a month. The amounts add up to its `added_cents`. */
export function additionsIn(month: string, record: MoneyRecord): MoneyAdded[] {
  const window = monthWindow(month);
  if (!window) return [];
  let running = record.first_usd;
  return record.additions.flatMap(({ at, usd, eth }) => {
    const before = cents(running);
    running += usd;
    const when = Date.parse(at);
    return when >= window.start.getTime() && when < window.end.getTime() && cents(running) > before ? [{ at, cents: cents(running) - before, eth }] : [];
  });
}

/**
 * Amounts in whole cents that add up to the total exactly: each is rounded down, and the cents left over go to those
 * that lost the most by it. What the lines don't account for is a line of its own.
 */
export function linesOf(rows: ReadonlyArray<{ id: string; name: string; jobs: number; spent: number }>, total: { cents: number; jobs: number }, rest: string): StatementLine[] {
  const lines = rows.filter((row) => row.jobs > 0 || row.spent > 0).map(({ id, name, jobs, spent }) => ({ id, name, jobs, cents: Math.floor(spent * 100 + 1e-7), lost: spent * 100 - Math.floor(spent * 100 + 1e-7) }));
  const jobs = lines.reduce((sum, line) => sum + line.jobs, 0);
  let over = total.cents - lines.reduce((sum, line) => sum + line.cents, 0);
  // Rounding can leave less than a cent a line, and a cent for the total's own. Anything more is somebody missing.
  if (total.jobs > jobs || over > lines.length + 1) lines.push({ id: "", name: rest, jobs: Math.max(0, total.jobs - jobs), cents: Math.max(0, over - lines.reduce((sum, line) => sum + line.lost, 0)), lost: 0 });
  const other = lines.find((line) => line.id === "");
  if (other) {
    other.cents = Math.round(other.cents);
    over -= other.cents;
  }
  const byLoss = lines.filter((line) => line !== other).sort((a, b) => b.lost - a.lost);
  const takers = byLoss.length > 0 ? byLoss : lines;
  for (let index = 0; over > 0 && takers.length > 0; index += 1, over -= 1) (takers[index % takers.length] as StatementLine).cents += 1;
  // Two sums read a moment apart can leave the lines a cent over the total.
  for (const line of [...lines].sort((a, b) => b.cents - a.cents)) {
    const back = Math.min(line.cents, Math.max(0, -over));
    line.cents -= back;
    over += back;
  }
  return lines.sort((a, b) => Number(a.id === "") - Number(b.id === "") || b.cents - a.cents || b.jobs - a.jobs).map(({ id, name, jobs: ran, cents: amount }) => ({ id, name, jobs: ran, cents: amount }));
}
