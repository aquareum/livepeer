import type { CustomerCost } from "../customer-jobs";
import { markupFor, type MarkupRule } from "../provider/types";
import type { CostClass, CostSummary, Fees } from "./types";

/** What is charged over the network's price. An owner's instance sells nothing and has none. */
export type CostsMarkup = Pick<MarkupRule, "default" | "perApp">;

/** What some jobs cost and, where they are sold, what they earned. */
export interface CostFigures {
  jobs: number;
  /** Paid to the network for work that has ended, failed work included. */
  spent: number;
  /** The part of it with nothing to show: work that failed, and work nobody could confirm. */
  failed: number;
  /** Paid for work that hasn't ended, which is in none of the others. */
  pending: number;
  /** Delivered work at its markup, where it was a customer's. Failed work earns nothing. Null where nothing is sold. */
  revenue: number | null;
  margin: number | null;
}

/** One line of Costs: a model, an account, or a customer an app named over a shared key. */
export interface CostRow extends CostFigures {
  id: string;
  name: string;
  /** Set for an app's customer: the app's own id for it, or null for what it named nobody for, and the shared key's name and account. */
  through?: { customer: string | null; app: string; account: string };
}

type Apps = CostSummary["by_app"];

const ENDED: ReadonlyArray<CostClass> = ["delivered", "failed_after_payment", "uncertain"];
const CLASSES: ReadonlyArray<CostClass> = [...ENDED, "pending"];

/** Which accounts are customers: everyone but these, or only these. Anyone else is the instance's own: its team and its shared keys. */
export type Customers = { except: ReadonlyArray<string> } | { only: ReadonlyArray<string> };

/** One summary with others added to it, or taken from it. Never less than nothing: the parts of a whole can be read a moment apart. */
function combine(whole: CostSummary, parts: ReadonlyArray<CostSummary>, sign: 1 | -1): CostSummary {
  const join = (a: number, b: number) => Math.max(0, a + sign * b);
  const fees = (a: Fees | undefined, b: Fees | undefined): Fees => ({
    fee_eth: String(join(Number(a?.fee_eth ?? 0), Number(b?.fee_eth ?? 0))),
    // Adding decimals as numbers leaves a trace far below anything that is charged.
    fee_usd: join(Number(a?.fee_usd ?? 0), Number(b?.fee_usd ?? 0)).toFixed(9),
    row_count: join(a?.row_count ?? 0, b?.row_count ?? 0),
  });
  const classes = (a: Partial<Record<CostClass, Fees>>, b: Partial<Record<CostClass, Fees>>) => Object.fromEntries(CLASSES.map((cls) => [cls, fees(a[cls], b[cls])])) as Record<CostClass, Fees>;
  return parts.reduce(
    (total, part) => ({
      ...total,
      by_class: classes(total.by_class, part.by_class),
      jobs_with_cost: join(total.jobs_with_cost, part.jobs_with_cost),
      jobs_pending: join(total.jobs_pending, part.jobs_pending),
      by_app: Object.fromEntries(
        [...new Set([...Object.keys(total.by_app), ...Object.keys(part.by_app)])]
          .map((app) => [app, classes(total.by_app[app] ?? {}, part.by_app[app] ?? {})] as const)
          .filter(([, sums]) => CLASSES.some((cls) => sums[cls].row_count > 0 || Number(sums[cls].fee_usd) > 0)),
      ),
    }),
    whole,
  );
}

/** What everyone's jobs cost, told apart: what customers ran, and what the instance ran for itself. `read` is the costs of the accounts named in `customers`. */
export function tellApart(whole: CostSummary, customers: Customers, read: ReadonlyArray<CostSummary>): { sold: CostSummary; own: CostSummary } {
  const rest = combine(whole, read, -1);
  const named = combine(combine(whole, [whole], -1), read, 1);
  return "only" in customers ? { sold: named, own: rest } : { sold: rest, own: named };
}

/**
 * The same sums for a whole instance, one app or one account, so that the views of Costs add up alike. Everything
 * run is a cost. Only what is in `sold` earned anything, which is all of it unless said otherwise.
 */
export function costFigures(apps: Apps, markup: CostsMarkup | null, sold: Apps = apps): CostFigures {
  const total = { jobs: 0, spent: 0, failed: 0, pending: 0, revenue: 0 };
  for (const [app, classes] of Object.entries(apps)) {
    const fee = (cls: CostClass) => Number(classes[cls]?.fee_usd ?? 0);
    const failed = fee("failed_after_payment") + fee("uncertain");
    total.jobs += ENDED.reduce((rows, cls) => rows + (classes[cls]?.row_count ?? 0), 0);
    total.spent += fee("delivered") + failed;
    total.failed += failed;
    total.pending += fee("pending");
    total.revenue += Number(sold[app]?.delivered?.fee_usd ?? 0) * (markup ? markupFor(app, markup) : 0);
  }
  return { ...total, revenue: markup ? total.revenue : null, margin: markup ? total.revenue - total.spent : null };
}

const bySpend = (a: CostRow, b: CostRow) => b.spent - a.spent || b.jobs - a.jobs;

/** Costs by model, most spent first. Named by the app, which the page puts into words. */
export const costsByApp = (summary: CostSummary, markup: CostsMarkup | null, sold: CostSummary = summary): CostRow[] =>
  Object.entries(summary.by_app).map(([app, classes]) => ({ id: app, name: app, ...costFigures({ [app]: classes }, markup, sold.by_app) })).sort(bySpend);

/**
 * Costs by an app's own customers (`docs/customer-costs.md`), most spent first. They are the app's to charge, so there is
 * no revenue. What a key ran for nobody in particular is a line only where it named others, so that they add up.
 */
export function costsByCustomer(customers: ReadonlyArray<CustomerCost>, apps: Readonly<Record<string, string>>): CostRow[] {
  const naming = new Set(customers.flatMap(({ account_id, customer }) => (customer === null ? [] : [account_id])));
  return customers
    .filter((row) => naming.has(row.account_id) && (row.jobs > 0 || row.cost_usd > 0))
    .map((row) => ({
      id: JSON.stringify([row.account_id, row.customer]),
      name: row.customer ?? "No customer named",
      through: { customer: row.customer, app: apps[row.account_id] ?? "Shared key", account: row.account_id },
      jobs: row.jobs,
      spent: row.cost_usd,
      failed: row.failed_usd,
      pending: 0,
      revenue: null,
      margin: null,
    }))
    .sort(bySpend);
}

/** Costs by account, most spent first. An account that ran nothing in the period is left out. */
export const costsByAccount = (accounts: ReadonlyArray<{ id: string; name: string }>, summaries: Readonly<Record<string, CostSummary | null>>, markup: CostsMarkup | null): CostRow[] =>
  accounts
    .flatMap(({ id, name }): CostRow[] => {
      const summary = summaries[id];
      return summary ? [{ id, name, ...costFigures(summary.by_app, markup), jobs: summary.jobs_with_cost }] : [];
    })
    .filter((row) => row.jobs > 0 || row.spent > 0)
    .sort(bySpend);
