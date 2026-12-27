import "server-only";

import type { MoneyRange, MoneySeries } from "@livepeer/api-client";

import { buildReaderClient } from "./client";

/** A range is a read of the engine for each of its steps, and Home asks for all four of them. */
const KEPT_MS = 60_000;

const kept = new Map<string, { at: number; money: Promise<MoneySeries> }>();

/** Home's chart over a range, by the reader's clock and up to a minute old. Callers must have checked the operator role first. */
export function keptMoney(range: MoneyRange, zone: string | undefined, now = Date.now()): Promise<MoneySeries> {
  for (const [key, { at }] of kept) if (now - at >= KEPT_MS) kept.delete(key);
  const key = `${range} ${zone ?? ""}`;
  const already = kept.get(key);
  if (already) return already.money;
  const money = buildReaderClient(zone).then((client) => client.getMoneySeries(range)).then(({ data }) => data);
  const entry = { at: now, money };
  kept.set(key, entry);
  // A failure isn't kept, so asking again reads again.
  money.catch(() => {
    if (kept.get(key) === entry) kept.delete(key);
  });
  return money;
}
