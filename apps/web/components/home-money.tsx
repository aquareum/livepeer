"use client";

import type { MoneyRange, MoneySeries } from "@livepeer/api-client";
import { HomeMoney, rangeOf } from "@livepeer/console";
import { useSearchParams } from "next/navigation";

import { HOME_RANGE } from "@/lib/home-range";

const hrefOf = (range: MoneyRange) => `/console?range=${range}`;

async function readMoney(range: MoneyRange): Promise<MoneySeries> {
  const response = await fetch(`/console/costs/over-time?range=${range}`, { redirect: "error" });
  if (!response.ok) throw new Error(`The chart couldn't be read (${response.status})`);
  return (await response.json()) as MoneySeries;
}

// The range is in the page's address, so it can be kept and shared, and changing it there loads nothing.
const choose = (range: MoneyRange) => window.history.replaceState(null, "", hrefOf(range));

/** Home's chart. The page starts reading the range it was opened at, and the chart reads the others itself. */
export function ConsoleHomeMoney(props: { first: Promise<MoneySeries | null>; firstRange: MoneyRange; selling: boolean }) {
  const range = rangeOf(useSearchParams().get("range") ?? undefined) ?? HOME_RANGE;
  return <HomeMoney {...props} range={range} onRange={choose} hrefOf={hrefOf} read={readMoney} />;
}
