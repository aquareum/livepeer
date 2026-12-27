"use client";

import type { MoneySeries } from "@livepeer/api-client";
import { cn, EASE_OUT_EXPO } from "@livepeer/ui";
import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

import { flowing } from "./flow";
import { usd } from "./format";
import { SHORT } from "./money-card";

/** Said where the figures were counted, so that a page is the same from the server and in the browser. */
const written = (at: string, timeZone: string, how: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat("en", { ...how, timeZone }).format(new Date(at));

/** When an hour is over, as what it is called counts everything up to then. */
const ended = (at: string): string => new Date(new Date(at).getTime() + 3_600_000).toISOString();

/** What a step is called when it is pointed at: how far into today, a day or a month. */
export function stepName({ range, steps, time_zone: zone }: MoneySeries, index: number): string {
  const at = steps[index]?.at ?? "";
  if (range === "today") return (steps[index + 1]?.later ?? true) ? "So far" : `By ${written(ended(at), zone, { hour: "numeric" })}`;
  if (range === "year") return written(at, zone, { month: "long", year: "numeric" });
  return index === steps.length - 1 ? "Today" : written(at, zone, { weekday: "short", month: "short", day: "numeric" });
}

/** The words under a step, for as many as there is room to read: every day of a week or month of a year, a date each week of a month, every six hours. */
function underStep({ range, steps, time_zone: zone }: MoneySeries, index: number): ReactNode {
  const at = steps[index]?.at ?? "";
  if (range === "today") return index % 6 === 0 ? written(at, zone, { hour: "numeric" }) : null;
  // Twelve names don't fit across a phone, and a year's first letters are read as easily.
  if (range === "year") return <><span className="sm:hidden">{written(at, zone, { month: "narrow" })}</span><span className="max-sm:hidden">{written(at, zone, { month: "short" })}</span></>;
  if (index === steps.length - 1) return "Today";
  if (range === "week") return written(at, zone, { weekday: "short" });
  return (steps.length - 1 - index) % 7 === 0 ? written(at, zone, { month: "short", day: "numeric" }) : null;
}

/**
 * What each step comes to, and all of them together. An hour alone is mostly nothing, so today adds up as it goes and its
 * last hour is the day so far. A day or a month stands for itself.
 */
export function comesTo(series: MoneySeries, of: (step: Pick<MoneySeries["steps"][number], "revenue_usd" | "wholesale_usd">) => number): { each: number[]; total: number } {
  let total = 0;
  const each = series.steps.map((step) => {
    total += of(step);
    return series.range === "today" ? total : of(step);
  });
  return { each, total };
}

/** Which step is pointed at, by a pointer, a finger drawn along them or the arrow keys. */
export function usePointedAt(series: MoneySeries) {
  const [at, setAt] = useState<number | null>(null);
  const most = series.steps.filter(({ later }) => !later).length - 1;
  return { at: at !== null && at <= most ? at : null, setAt, most };
}

/** Two amounts to read heights against: round, and no higher than the highest point. */
function marksUnder(most: number): number[] {
  if (most <= 0) return [];
  const ten = 10 ** Math.floor(Math.log10(most / 2));
  const step = ([5, 4, 3, 2, 1.5, 1].find((times) => times * ten <= most / 2) ?? 1) * ten;
  return [step, step * 2];
}

export interface MoneyLine {
  id: string;
  values: ReadonlyArray<number>;
}

/** Where the lines are while they turn from one range's into another's. */
interface Drawn {
  /** How far across they come: today's stop at the hour it is. */
  across: number;
  /** Each line, as shares of the height. */
  lines: number[][];
}

const mix = (from: number, to: number, by: number) => from + (to - from) * by;

/** The lines as they should be, reached from wherever they were. */
function useDrawn(target: Drawn): Drawn {
  const still = useReducedMotion();
  const [drawn, setDrawn] = useState(target);
  const latest = useRef(target);
  const key = JSON.stringify(target);
  useEffect(() => {
    const to = JSON.parse(key) as Drawn;
    const from = latest.current;
    const show = (next: Drawn) => {
      latest.current = next;
      setDrawn(next);
    };
    if (still) return show(to);
    const moving = animate(0, 1, {
      duration: 0.7,
      ease: EASE_OUT_EXPO,
      onUpdate: (by) => show({ across: mix(from.across, to.across, by), lines: to.lines.map((line, index) => line.map((value, place) => mix(from.lines[index]?.[place] ?? 0, value, by))) }),
    });
    return () => moving.stop();
  }, [key, still]);
  return drawn;
}

type Edge = ReadonlyArray<number>;

/** The room between two edges, as a shape to cut an element to. */
function between(over: Edge, under: Edge, across: number): string {
  const point = (value: number, place: number, all: Edge) => `${((place / (all.length - 1)) * across * 100).toFixed(2)}% ${((1 - value) * 100).toFixed(2)}%`;
  return `polygon(${[...over.map(point), ...under.map(point).reverse()].join(",")})`;
}

/** A line from one share of its length to another. */
function through(line: Edge, across: number, from: number, to: number): string {
  const last = line.length - 1;
  const [first, end] = [Math.round(from * last), Math.round(to * last)];
  return `M${line.slice(first, end + 1).map((value, index) => `${(((first + index) / last) * across).toFixed(4)} ${(1 - value).toFixed(4)}`).join("L")}`;
}

const FILL = "pointer-events-none absolute inset-0 transition-opacity duration-300";

/**
 * Money over a range, as lines that flow through each step of it. Where there are two, the room between them is what was
 * kept, or striped where it was lost. The one `forward` stands out, and the rest stay behind it to compare with.
 */
export function MoneyLines({ series, name, lines, forward, pointed: { at, setAt, most }, says }: { series: MoneySeries; name: string; /** What was earned, then what was paid. Or one alone. */ lines: readonly [MoneyLine, MoneyLine?]; /** A line's id, or none of them for the room between. */ forward: string; pointed: ReturnType<typeof usePointedAt>; /** A step's figures, in words. */ says: (index: number) => string }) {
  const { steps } = series;
  const shown = lines.filter((line) => line !== undefined);
  const highest = Math.max(0, ...shown.flatMap(({ values }) => values));
  // A little room above, so that the highest point isn't cut in half.
  const top = highest > 0 ? highest * 1.06 : 1;
  const gaps = Math.max(1, steps.length - 1);
  const { across, lines: drawn } = useDrawn({ across: most / gaps, lines: shown.map(({ values }) => flowing(values.slice(0, most + 1)).map((value) => Math.round((value / top) * 10_000) / 10_000)) });
  const over = drawn[0] ?? [];
  const under = drawn[1];
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    setAt(Math.min(most, Math.max(0, Math.round(((event.clientX - left) / width) * gaps))));
  };
  const move = (event: KeyboardEvent) => {
    const to = { ArrowLeft: (at ?? most + 1) - 1, ArrowRight: (at ?? most - 1) + 1, Home: 0, End: most }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    setAt(Math.min(most, Math.max(0, to)));
  };
  // The day or month it is isn't over, so the way to it is dotted. Today has only what has already happened.
  const whole = series.range === "today" || most < 1 ? 1 : (most - 1) / most;
  const spot = at ?? most;
  const left = `${(spot / gaps) * 100}%`;
  return (
    <div className="mt-6 flex flex-1 flex-col pl-1 pr-10">
      <div
        role="slider"
        tabIndex={0}
        aria-label={name}
        aria-valuemin={0}
        aria-valuemax={most}
        aria-valuenow={spot}
        aria-valuetext={`${stepName(series, spot)}: ${says(spot)}`}
        className="relative min-h-[164px] flex-1 cursor-crosshair touch-pan-y rounded-[6px] outline-none focus-visible:ring-1 focus-visible:ring-ring"
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={() => setAt(null)}
        onKeyDown={move}
        onBlur={() => setAt(null)}
      >
        {[0, ...marksUnder(highest)].map((amount) => (
          <span key={amount} aria-hidden className={cn("pointer-events-none absolute -left-1 -right-10 border-t", amount === 0 ? "border-foreground/[0.1]" : "border-dashed border-foreground/[0.06]")} style={{ top: `${(1 - amount / top) * 100}%` }}>
            {amount === 0 ? null : <span className="absolute right-0 top-1 text-[11px] leading-none tabular-nums text-subtle-foreground">{Number.isInteger(amount) ? `$${amount.toLocaleString("en")}` : usd(amount)}</span>}
          </span>
        ))}
        {drawn.map((line, index) => (
          <span key={index} aria-hidden className={cn(FILL, "bg-gradient-to-b from-foreground/[0.16] to-foreground/[0.01]", shown[index]?.id !== forward && (index === 1 && !shown.some(({ id }) => id === forward) ? "opacity-40" : "opacity-0"))} style={{ clipPath: between(line, line.map(() => 0), across) }} />
        ))}
        {under ? (
          <span aria-hidden className={cn(FILL, shown.some(({ id }) => id === forward) && "opacity-0")}>
            <span className="absolute inset-0 bg-gradient-to-b from-margin/70 to-margin/25" style={{ clipPath: between(over.map((value, place) => Math.max(value, under[place] ?? 0)), under, across) }} />
            <span className={cn("absolute inset-0", SHORT)} style={{ clipPath: between(under, over.map((value, place) => Math.min(value, under[place] ?? 0)), across) }} />
          </span>
        ) : null}
        <svg aria-hidden viewBox="0 0 1 1" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full overflow-visible">
          {drawn.map((line, index) => (
            <g key={index} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className={cn("transition-[color] duration-300", inkOf(shown, index, forward))}>
              <path vectorEffect="non-scaling-stroke" d={through(line, across, 0, whole)} />
              {whole < 1 ? <path vectorEffect="non-scaling-stroke" strokeDasharray="1 5" d={through(line, across, whole, 1)} /> : null}
            </g>
          ))}
        </svg>
        {/* What is past the step pointed at fades back, so the line reads up to it. */}
        <span aria-hidden className={cn("pointer-events-none absolute -bottom-px -right-1.5 -top-2 border-l border-foreground/40 bg-card/70 transition-opacity duration-150", at === null && "opacity-0")} style={{ left }} />
        {shown.map(({ id, values }, index) => (
          <span key={id} aria-hidden className={cn("pointer-events-none absolute size-0 transition-[color] duration-300", inkOf(shown, index, forward))} style={{ left: at === null ? `${across * 100}%` : left, top: `${(1 - (at === null ? (drawn[index]?.at(-1) ?? 0) : (values[at] ?? 0) / top)) * 100}%` }}>
            {at === null && index === 0 ? <span className="absolute -left-2 -top-2 size-4 animate-ping rounded-full bg-current opacity-25 [animation-duration:2.4s] motion-reduce:hidden" /> : null}
            <span className="absolute -left-[7px] -top-[7px] size-3.5 rounded-full bg-card p-[3px]"><span className="block size-2 rounded-full bg-current" /></span>
          </span>
        ))}
      </div>
      <div aria-hidden className="relative mt-3 h-4 text-[12px] leading-4 text-subtle-foreground">
        {steps.map((_, index) => (
          <span key={index} className={cn("absolute whitespace-nowrap transition-colors duration-200", index / gaps < 0.05 ? "-left-1" : "-translate-x-1/2", index === at && "text-foreground")} style={index / gaps < 0.05 ? undefined : { left: `${(index / gaps) * 100}%` }}>{underStep(series, index)}</span>
        ))}
      </div>
    </div>
  );
}

/** The one brought forward is bright. With none, the first is, and the second is what it is measured from. */
function inkOf(lines: ReadonlyArray<MoneyLine>, index: number, forward: string): string {
  const id = lines[index]?.id;
  if (lines.some((line) => line.id === forward)) return id === forward ? "text-foreground" : "text-foreground/20";
  return index === 0 ? "text-foreground" : "text-foreground/45";
}
