"use client";

import { Button, Input, Popover, PopoverContent, PopoverTrigger, SELECT_FIELD, SelectFieldText, cn } from "@livepeer/ui";
import { Check } from "lucide-react";
import { useId, useState } from "react";

import { Unfold } from "./unfold";

/** How far back a list goes: any time, the last so many days, or from one day to another (YYYY-MM-DD), either of which can be left open. */
export type TimeChosen = "any" | "today" | "week" | "month" | { from: string | null; to: string | null };

const CHOICES = [
  { value: "any", label: "Any time" },
  { value: "today", label: "Today" },
  { value: "week", label: "Last 7 days" },
  { value: "month", label: "Last 30 days" },
] as const;

/** A day as it is written, without a zone: it is the same day wherever it is read. */
const short = (day: string): string => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

/** A choice of time in words: "Last 7 days", "Dec 1 – Dec 15", "From Dec 1". */
export function whenWords(when: TimeChosen): string {
  if (typeof when === "string") return CHOICES.find(({ value }) => value === when)?.label ?? "Any time";
  const { from, to } = when;
  if (from && to) return from === to ? short(from) : `${short(from)} – ${short(to)}`;
  return from ? `From ${short(from)}` : to ? `Until ${short(to)}` : "Any time";
}

const row = "flex min-h-10 w-full items-center gap-2.5 rounded-field px-2.5 py-1.5 text-left text-body outline-none hover:bg-hover focus-visible:bg-hover";

/** When what is listed happened: one of a few spans, or between two days, which the same surface grows to ask for. */
export function TimeMenu({ label, value, onChange, className }: { /** What the time is of, such as "Changes made". */ label: string; value: TimeChosen; onChange: (when: TimeChosen) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const custom = typeof value !== "string";
  const [asking, setAsking] = useState(custom);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const days = useId();
  const show = (next: boolean) => {
    // Each time it opens it is as the list is, and not as it was left.
    if (next) {
      setAsking(custom);
      setFrom(custom ? (value.from ?? "") : "");
      setTo(custom ? (value.to ?? "") : "");
    }
    setOpen(next);
  };
  const pick = (when: TimeChosen) => {
    setOpen(false);
    onChange(when);
  };
  const mark = (on: boolean) => (on ? <Check aria-hidden className="size-4 shrink-0" /> : null);
  return (
    <Popover open={open} onOpenChange={show}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`${label}: ${whenWords(value)}`} className={cn(SELECT_FIELD, className)}>
          <SelectFieldText label={whenWords(value)} />
        </button>
      </PopoverTrigger>
      <PopoverContent sideOffset={6} aria-label={label} className="w-(--radix-popover-trigger-width) min-w-64">
        {CHOICES.map((choice) => (
          <button key={choice.value} type="button" aria-pressed={!asking && value === choice.value} className={row} onClick={() => pick(choice.value)}>
            <span className="flex-1">{choice.label}</span>
            {mark(!asking && value === choice.value)}
          </button>
        ))}
        <button type="button" aria-expanded={asking} aria-controls={days} className={row} onClick={() => setAsking(true)}>
          <span className="flex-1">Custom range</span>
          {mark(asking)}
        </button>
        <Unfold open={asking}>
          <form
            id={days}
            className="flex flex-col gap-3 px-2.5 pb-2 pt-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (from || to) pick({ from: from || null, to: to || null });
            }}
          >
            {/* 16px on a phone, since iOS zooms the page into anything smaller. */}
            <label className="flex items-center gap-3 text-[13px] text-muted-foreground"><span className="w-10 shrink-0">From</span><Input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} className="h-9 min-w-0 text-[16px] md:text-[13px]" /></label>
            <label className="flex items-center gap-3 text-[13px] text-muted-foreground"><span className="w-10 shrink-0">To</span><Input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} className="h-9 min-w-0 text-[16px] md:text-[13px]" /></label>
            <Button type="submit" size="sm" variant="primary" disabled={!from && !to}>Show</Button>
          </form>
        </Unfold>
      </PopoverContent>
    </Popover>
  );
}
