import type { MarkupRule } from "../provider/types";
import type { CostClass, CostSummary } from "./types";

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
  /** Delivered work at its markup. Failed work earns nothing. Null where nothing is sold. */
  revenue: number | null;
  margin: number | null;
}

/** One line of Costs: a model or service, or an account. */
export interface CostRow extends CostFigures {
  id: string;
  name: string;
}

type Apps = CostSummary["by_app"];

const ENDED: ReadonlyArray<CostClass> = ["delivered", "failed_after_payment", "uncertain"];

/** The same sums for a whole instance, one app or one account, so that the views of Costs add up alike. */
export function costFigures(apps: Apps, markup: CostsMarkup | null): CostFigures {
  const total = { jobs: 0, spent: 0, failed: 0, pending: 0, revenue: 0 };
  for (const [app, classes] of Object.entries(apps)) {
    const fee = (cls: CostClass) => Number(classes[cls]?.fee_usd ?? 0);
    const failed = fee("failed_after_payment") + fee("uncertain");
    total.jobs += ENDED.reduce((rows, cls) => rows + (classes[cls]?.row_count ?? 0), 0);
    total.spent += fee("delivered") + failed;
    total.failed += failed;
    total.pending += fee("pending");
    total.revenue += fee("delivered") * (markup?.perApp?.[app] ?? markup?.default ?? 0);
  }
  return { ...total, revenue: markup ? total.revenue : null, margin: markup ? total.revenue - total.spent : null };
}

const bySpend = (a: CostRow, b: CostRow) => b.spent - a.spent || b.jobs - a.jobs;

/** Costs by model or service, most spent first. Named by the app, which the page puts into words. */
export const costsByApp = (summary: CostSummary, markup: CostsMarkup | null): CostRow[] =>
  Object.entries(summary.by_app).map(([app, classes]) => ({ id: app, name: app, ...costFigures({ [app]: classes }, markup) })).sort(bySpend);

/** Costs by account, most spent first. An account that ran nothing in the period is left out. */
export const costsByAccount = (accounts: ReadonlyArray<{ id: string; name: string }>, summaries: Readonly<Record<string, CostSummary | null>>, markup: CostsMarkup | null): CostRow[] =>
  accounts
    .flatMap(({ id, name }): CostRow[] => {
      const summary = summaries[id];
      return summary ? [{ id, name, ...costFigures(summary.by_app, markup), jobs: summary.jobs_with_cost }] : [];
    })
    .filter((row) => row.jobs > 0 || row.spent > 0)
    .sort(bySpend);
