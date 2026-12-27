"use client";

import type { MoneySeries } from "@livepeer/api-client";
import type { ReactNode } from "react";

import { usd } from "./format";
import { comesTo, MoneyLines, stepName, usePointedAt } from "./money-lines";
import { changeSince, MoneyCard } from "./money-card";

/**
 * What the network was paid over a range, as a line through each step of it. Pointing at one turns the figure into that
 * one's, so there is one number to look at and it is always the one asked about.
 */
export function SpendChart({ series, ranges }: { series: MoneySeries; ranges: ReactNode }) {
  const pointed = usePointedAt(series);
  const { at } = pointed;
  const { each: spent, total } = comesTo(series, (step) => step.wholesale_usd);
  return (
    <MoneyCard
      name="Spent"
      figures={[{ id: "spent", label: "Spent", value: at === null ? total : (spent[at] ?? 0), note: at === null ? changeSince({ now: total, before: series.before?.wholesale_usd ?? null, range: series.range }) : stepName(series, at) }]}
      ranges={ranges}
    >
      <MoneyLines series={series} name="Spent over time" lines={[{ id: "spent", values: spent }]} forward="spent" pointed={pointed} says={(index) => usd(spent[index])} />
    </MoneyCard>
  );
}
