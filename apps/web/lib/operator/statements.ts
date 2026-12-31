import "server-only";

import { ACCOUNT_COSTS_MAX, additionsIn, costFigures, costsByAccount, costsByApp, lastMonths, linesOf, moneyAdded, monthWindow, statementMonth, type CostSummary, type MoneyRecord, type OperatorClient, type Sourced, type SpentUntil, type Statement, type StatementMonth } from "@livepeer/api-client";
import { label } from "@livepeer/console/format";

import { listFundingReadings, noteFunding } from "./funding-readings";
import { actorNames } from "./names";
import { namesOf } from "./users";

/** Before any instance there has been. */
const BEGINNING = new Date(0);
const AT_ONCE = 8;
/** How many months are listed, and the most that can be asked for. */
export const MONTHS_SHOWN = 12;
export const MONTHS_MAX = 120;

type Client = Pick<OperatorClient, "getCostSummary" | "getAccountCosts" | "listActors" | "listSharedApiKeys" | "provider">;

const spentIn = (summary: CostSummary): SpentUntil => {
  const { spent, jobs } = costFigures(summary.by_app, null);
  return { usd: spent, jobs };
};
const until = async (client: Client, end: Date) => {
  const { data, source } = await client.getCostSummary({ start: BEGINNING, end });
  return { ...spentIn(data), source };
};

/** What came in and when, with what the funds hold at this moment written down first. */
async function record(client: Client): Promise<MoneyRecord> {
  await noteFunding(await client.provider.budgets.listGrants());
  return moneyAdded(await listFundingReadings());
}

/** The latest months, newest first, back to the first one with anything in it. `earlier` is whether there are more. */
export async function listStatements(client: Client, count = MONTHS_SHOWN, now = new Date()): Promise<Sourced<StatementMonth[]> & { earlier: boolean }> {
  const months = lastMonths(Math.min(MONTHS_MAX, Math.max(1, Math.floor(count))), now);
  const windows = months.map((month) => monthWindow(month) as { start: Date; end: Date });
  // Where one month ends the next begins, so each moment is read once.
  const moments = [now, ...windows.slice(1).map(({ end }) => end), (windows.at(-1) as (typeof windows)[number]).start];
  const totals: Array<Awaited<ReturnType<typeof until>>> = [];
  const [money] = await Promise.all([
    record(client),
    (async () => {
      for (let from = 0; from < moments.length; from += AT_ONCE) totals.push(...(await Promise.all(moments.slice(from, from + AT_ONCE).map((moment) => until(client, moment)))));
    })(),
  ]);
  const all = months.map((month, index) => statementMonth(month, totals[index + 1] as SpentUntil, totals[index] as SpentUntil, money, now));
  const earlier = (totals.at(-1) as SpentUntil).jobs > 0;
  const source = totals[0]?.source ?? "mock";
  const first = all.findLastIndex((month) => month.jobs > 0 || month.spent_cents > 0 || (month.added_cents ?? 0) > 0);
  return { data: earlier ? all : all.slice(0, first + 1), source, earlier: earlier && months.length < MONTHS_MAX };
}

/** One month with where its money went. Null for what isn't a month there has been. */
export async function readStatement(client: Client, month: string, now = new Date()): Promise<Sourced<Statement> | null> {
  const window = monthWindow(month);
  if (!window || window.start > now) return null;
  // A month under way is read as far as it has got.
  const end = window.end < now ? window.end : now;
  const [money, from, to, inMonth, actors] = await Promise.all([record(client), until(client, window.start), until(client, end), client.getCostSummary({ start: window.start, end }), client.listActors()]);
  const figures = statementMonth(month, from, to, money, now);
  const accounts = [...actors.data].sort((a, b) => (b.last_seen_at ?? "").localeCompare(a.last_seen_at ?? "")).slice(0, ACCOUNT_COSTS_MAX).map((actor) => actor.actor_id);
  const [costs, known, signedIn] = await Promise.all([client.getAccountCosts(accounts, { start: window.start, end }), actorNames(client as OperatorClient, actors.data), namesOf(client as OperatorClient, accounts)]);
  const { failed, pending } = costFigures(inMonth.data.by_app, null);
  const { failed_after_payment: lost, uncertain } = inMonth.data.by_class;
  const total = { cents: figures.spent_cents, jobs: figures.jobs };
  const statement: Statement = {
    ...figures,
    starts_at: window.start.toISOString(),
    ends_at: window.end.toISOString(),
    additions: figures.added_cents === null ? [] : additionsIn(month, money),
    failed: { jobs: (lost?.row_count ?? 0) + (uncertain?.row_count ?? 0), cents: Math.round(failed * 100) },
    pending_cents: Math.round(pending * 100),
    by_model: linesOf(costsByApp(inMonth.data, null).map((row) => ({ ...row, name: label(row.id) })), total, "Other"),
    by_account: linesOf(costsByAccount(accounts.map((id) => ({ id, name: signedIn.get(id) ?? known[id] ?? id })), costs.data, null), total, "Everyone else"),
  };
  return { data: statement, source: inMonth.source };
}
