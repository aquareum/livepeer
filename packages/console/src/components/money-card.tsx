"use client";

import type { MoneyRange } from "@livepeer/api-client";
import { cn, LAYOUT_SPRING, RollingNumber } from "@livepeer/ui";
import { motion } from "motion/react";
import { useId, type ReactNode } from "react";

import { usd } from "./format";

export const SHORT = "hatch bg-foreground/[0.05] text-foreground/40";

const BEFORE = { today: "this time yesterday", week: "last week", month: "last month", year: "last year" } as const;

/** How a figure compares with the same time before, with the words there is only room for on a wide card apart. */
export interface Change {
  by: string;
  on: string;
}

const LENGTH = { today: "Today", week: "7 days", month: "30 days", year: "12 months" } as const;

/** Where there is nothing before, or either is a loss, a share of it means nothing: how long the figure is for is said instead. */
export function changeSince({ now, before, range }: { now: number; before: number | null; range: MoneyRange }): Change | string {
  if (before === null || before <= 0 || now < 0) return LENGTH[range];
  const change = Math.round((now / before - 1) * 100);
  return change === 0 ? { by: "Same", on: `as ${BEFORE[range]}` } : { by: `${change > 0 ? "Up" : "Down"} ${Math.abs(change)}%`, on: `on ${BEFORE[range]}` };
}

/** Cents stop mattering in the thousands, and three figures share a phone's width. */
const Dollars = ({ value }: { value: number }) => <RollingNumber value={value} format={(amount) => usd(amount, Math.abs(amount) >= 1000 ? 0 : 2)} />;

export interface MoneyFigure {
  id: string;
  label: ReactNode;
  value: number;
  /** The colour of the line under it when it is the one chosen. */
  tone?: string;
  /** How it compares with before, or which step it is for. */
  note?: Change | string;
}

function Words({ label, value, note, chosen = false }: Omit<MoneyFigure, "id" | "tone"> & { chosen?: boolean }) {
  return (
    <>
      <span className={cn("block truncate text-[13px] leading-5 transition-colors duration-200", chosen ? "text-foreground" : "text-muted-foreground group-hover/figure:text-foreground")}>{label}</span>
      <span className="mt-0.5 block text-[21px] font-semibold leading-8 tracking-[-0.025em] @[560px]:text-[28px] @[560px]:leading-9"><Dollars value={value} /></span>
      {note === undefined ? null : (
        <span className="block h-[18px] truncate text-[12px] leading-[18px] text-subtle-foreground">
          {typeof note === "string" ? note : <>{note.by}<span className="@max-[640px]:sr-only"> {note.on}</span></>}
        </span>
      )}
    </>
  );
}

/** Fades what a new time range is about to change. */
const WAITING = "[:has([aria-label='Time_range'][data-waiting])_&]:opacity-40";

/** A page's money: its figures in equal parts, one size, in a row. */
export function MoneyFigures({ figures }: { figures: ReadonlyArray<MoneyFigure> }) {
  return (
    <div className={cn("@container rounded-card border border-hairline bg-card py-3.5 transition-opacity duration-300", WAITING)}>
      <div className="grid grid-cols-3 px-1 @[560px]:px-2">{figures.map(({ id, ...words }) => <div key={id} className={CELL}><Words {...words} /></div>)}</div>
    </div>
  );
}

const CELL = "relative min-w-0 px-3 text-left @[560px]:px-4";

/**
 * Money over time: its figures in equal parts across the top, and a picture under them. Where they can be chosen between,
 * a line in the picture's own colour slides along the edge to the one chosen. While another range is on its way, what is
 * there fades back.
 */
export function MoneyCard({ name, figures, chosen, onChoose, ranges, children }: { name: string; figures: ReadonlyArray<MoneyFigure>; /** The figure brought forward in the picture, where there is a choice of them. */ chosen?: string; onChoose?: (id: string) => void; ranges: ReactNode; children: ReactNode }) {
  const mark = useId();
  return (
    <section aria-label={name} className="@container flex h-full flex-col rounded-card border border-hairline bg-card">
      <div className={cn("flex flex-1 flex-col transition-opacity duration-300", WAITING)}>
        <div className={cn("grid px-1 @[560px]:px-2", figures.length > 1 && "grid-cols-3", onChoose && "border-b border-hairline")}>
          {figures.map(({ id, tone, ...words }) =>
            onChoose ? (
              <button key={id} type="button" aria-pressed={id === chosen} onClick={() => onChoose(id)} className={cn(CELL, "group/figure rounded-t-[14px] pb-3.5 pt-4 outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring")}>
                <Words {...words} chosen={id === chosen} />
                {id === chosen ? <motion.span aria-hidden layoutId={mark} transition={LAYOUT_SPRING} className={cn("absolute inset-x-3 -bottom-px h-0.5 rounded-full transition-colors duration-300 @[560px]:inset-x-4", tone)} /> : null}
              </button>
            ) : (
              <div key={id} className={cn(CELL, "pt-4")}><Words {...words} /></div>
            ),
          )}
        </div>
        <div className="flex flex-1 flex-col px-4 @[560px]:px-6">{children}</div>
      </div>
      <div className="mb-4 mt-5 self-center">{ranges}</div>
    </section>
  );
}

/** The card while its figures are read: the same height, so nothing under it moves when they come. */
export function MoneyCardLoading({ name, figures, ranges }: { name: string; figures: number; ranges: ReactNode }) {
  return (
    <section role="status" aria-label={`${name} loading`} className="@container flex h-full flex-col rounded-card border border-hairline bg-card">
      <div aria-hidden className={cn("grid px-1 @[560px]:px-2", figures > 1 && "grid-cols-3 border-b border-hairline")}>
        {Array.from({ length: figures }, (_, index) => (
          <div key={index} className={cn(CELL, "h-[102px] animate-pulse pt-5 @[560px]:h-[106px]", figures === 1 && "h-[88px] @[560px]:h-[92px]")}>
            <span className="block h-3 w-16 rounded-[3px] bg-foreground/[0.06]" />
            <span className="mt-3 block h-6 w-20 rounded-[5px] bg-foreground/[0.08]" />
          </div>
        ))}
      </div>
      <div aria-hidden className="mt-6 min-h-[192px] flex-1" />
      <div className="mb-4 mt-5 self-center">{ranges}</div>
    </section>
  );
}
