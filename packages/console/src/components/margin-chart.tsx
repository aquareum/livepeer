"use client";

import type { MoneySeries } from "@livepeer/api-client";
import { useState, type ReactNode } from "react";

import { usd } from "./format";
import { comesTo, MoneyLines, stepName, usePointedAt } from "./money-lines";
import { changeSince, MoneyCard } from "./money-card";

type Earned = Pick<MoneySeries["steps"][number], "revenue_usd" | "wholesale_usd">;

const FIGURES = [
  { id: "margin", name: "Margin", tone: "bg-margin", of: ({ revenue_usd, wholesale_usd }: Earned) => revenue_usd - wholesale_usd },
  { id: "revenue", name: "Revenue", tone: "bg-foreground", of: ({ revenue_usd }: Earned) => revenue_usd },
  { id: "cost", name: "Network cost", tone: "bg-foreground", of: ({ wholesale_usd }: Earned) => wholesale_usd },
] as const;

/**
 * What was kept, earned and paid over a range. Revenue and cost are lines, and margin is the room between them, so one
 * picture has all three and choosing a figure brings its part forward. Pointing at a step turns all three into that one's.
 */
export function MarginChart({ series, ranges }: { series: MoneySeries; ranges: ReactNode }) {
  const [chosen, setChosen] = useState<string>("margin");
  const pointed = usePointedAt(series);
  const { at } = pointed;
  const { id, name } = FIGURES.find((figure) => figure.id === chosen) ?? FIGURES[0];
  const money = { margin: comesTo(series, FIGURES[0].of), revenue: comesTo(series, FIGURES[1].of), cost: comesTo(series, FIGURES[2].of) };
  return (
    <MoneyCard
      name="Margin, revenue and network cost"
      figures={FIGURES.map((figure) => {
        const { each, total } = money[figure.id];
        return {
          id: figure.id,
          tone: figure.tone,
          label: figure.id === "revenue" && series.revenue_estimated ? <><span className="@[560px]:hidden">Est. revenue</span><span className="@max-[560px]:hidden">Estimated revenue</span></> : figure.name,
          value: at === null ? total : (each[at] ?? 0),
          note: at === null ? changeSince({ now: total, before: series.before ? figure.of(series.before) : null, range: series.range }) : stepName(series, at),
        };
      })}
      chosen={id}
      onChoose={setChosen}
      ranges={ranges}
    >
      <MoneyLines series={series} name={`${name} over time`} lines={[{ id: "revenue", values: money.revenue.each }, { id: "cost", values: money.cost.each }]} forward={id} pointed={pointed} says={(index) => usd(money[id].each[index])} />
    </MoneyCard>
  );
}
