"use client";

import type { MoneyRange, MoneySeries } from "@livepeer/api-client";
import { useCallback, useEffect, useRef, useState } from "react";

import { MarginChart } from "./margin-chart";
import { MoneyCardLoading } from "./money-card";
import { RANGES, RangeSwitch } from "./range";
import { SpendChart } from "./spend-chart";

/** How old a range's figures can be before choosing it reads them again. */
const FRESH_MS = 60_000;

/** Null where it couldn't be read. */
type Held = Partial<Record<MoneyRange, MoneySeries | null>>;

/**
 * Each range's figures. The first comes with the page. The others are read after it, one at a time, so that they are
 * there before they are asked for.
 */
function useMoney(first: Promise<MoneySeries | null>, firstRange: MoneyRange, read: (range: MoneyRange) => Promise<MoneySeries>) {
  const [held, setHeld] = useState<Held>({});
  const asked = useRef(new Map<MoneyRange, { at: number; done: Promise<boolean> }>());

  /** Reads a range unless it was read lately. Says whether it could be. */
  const ask = useCallback((range: MoneyRange): Promise<boolean> => {
    const reads = asked.current;
    const already = reads.get(range);
    if (already && Date.now() - already.at < FRESH_MS) return already.done;
    // One that failed goes back to waiting. Older figures stay until newer ones come.
    setHeld((was) => (was[range] === null ? { ...was, [range]: undefined } : was));
    const done = read(range).then(
      (money) => {
        if (asked.current === reads) setHeld((was) => ({ ...was, [range]: money }));
        return true;
      },
      () => {
        reads.delete(range);
        if (asked.current === reads) setHeld((was) => ({ ...was, [range]: was[range] ?? null }));
        return false;
      },
    );
    reads.set(range, { at: Date.now(), done });
    return done;
  }, [read]);

  useEffect(() => {
    // A page read again has been counted again, perhaps by another clock, so what was held goes once it arrives.
    const reads = new Map<MoneyRange, { at: number; done: Promise<boolean> }>();
    asked.current = reads;
    // What a page sends isn't a whole promise: its `then` gives nothing back.
    const done = Promise.resolve(first).then((money) => {
      if (asked.current !== reads) return false;
      if (!money) reads.delete(firstRange);
      setHeld({ [firstRange]: money });
      return money !== null;
    });
    reads.set(firstRange, { at: Date.now(), done });
    void (async () => {
      if (!(await done)) return;
      for (const { value } of RANGES) if (asked.current !== reads || !(await ask(value))) return;
    })();
    return () => {
      if (asked.current === reads) asked.current = new Map();
    };
  }, [first, firstRange, ask]);

  return { held, ask };
}

export interface HomeMoneyProps {
  /** The figures for `firstRange`, on their way with the page. Null when they couldn't be read. */
  first: Promise<MoneySeries | null>;
  firstRange: MoneyRange;
  range: MoneyRange;
  onRange: (range: MoneyRange) => void;
  hrefOf: (range: MoneyRange) => string;
  read: (range: MoneyRange) => Promise<MoneySeries>;
  selling: boolean;
}

/**
 * What came in and went out over a range, or only what was spent where nothing is sold. One range's chart stays, faded,
 * until the next one's figures are there to turn into.
 */
export function HomeMoney({ first, firstRange, range, onRange, hrefOf, read, selling }: HomeMoneyProps) {
  const { held, ask } = useMoney(first, firstRange, read);
  const [last, setLast] = useState(range);
  const here = held[range] !== undefined;
  useEffect(() => {
    if (here) setLast(range);
  }, [here, range]);
  useEffect(() => void ask(range), [ask, range]);
  const choose = (to: MoneyRange) => {
    onRange(to);
    // Pressing the one that is shown reads it again if it couldn't be read, or has grown old.
    if (to === range) void ask(to);
  };
  const ranges = <RangeSwitch bare value={range} hrefOf={hrefOf} onChoose={choose} waiting={!here} />;
  const money = here ? held[range] : held[last];
  if (money === undefined) return <MoneyCardLoading name={selling ? "Margin, revenue and network cost" : "Spent"} figures={selling ? 3 : 1} ranges={ranges} />;
  if (money === null) {
    return (
      <div className="flex min-h-[376px] flex-col items-center justify-center gap-3 rounded-card border border-dashed border-input px-6 text-center text-[13px] text-muted-foreground">
        These figures couldn’t be read from the engine. Try again in a moment.
        {ranges}
      </div>
    );
  }
  return selling ? <MarginChart series={money} ranges={ranges} /> : <SpendChart series={money} ranges={ranges} />;
}
