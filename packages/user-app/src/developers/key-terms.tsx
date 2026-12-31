"use client";

import type { Makes } from "@livepeer/api-client/makes";
import type { ApiKey } from "@livepeer/api-client/types";
import { Badge, cn, DURATION, EASE_OUT_EXPO, FilterButton, Input, MakesIcon, MultiSelect, Popover, PopoverContent, PopoverTrigger, Button } from "@livepeer/ui";
import { Check } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { Fragment, useId, useState, useSyncExternalStore, type ReactNode } from "react";

import { DAY_MS, dayValue, endOfDay, endOfDayValue, endsWords, shortDay } from "./key-ends";

/** A model a key can be held to, by the name before any size. */
export interface KeyModel {
  model: string;
  name: string;
  makes: Makes;
  group: string;
}

/** When a key ends and what it may run. Null for either is no such rule. */
export interface KeyTerms {
  expiresAt: string | null;
  models: string[] | null;
}

export const NO_TERMS: KeyTerms = { expiresAt: null, models: null };

const LASTS = [{ days: 7, label: "In 7 days" }, { days: 30, label: "In 30 days" }, { days: 90, label: "In 90 days" }, { days: 365, label: "In a year" }];
const row = "flex min-h-10 w-full items-center gap-2.5 rounded-field px-2.5 py-1.5 text-left text-body outline-none hover:bg-hover focus-visible:bg-hover";

/**
 * When a key stops by itself: never, after one of a few spans, or on a day, which the same surface grows to ask for. With
 * `latest`, the last moment the instance lets it work, never is that instead, and nothing after it is offered.
 */
export function EndsMenu({ value, latest = null, onChange }: { value: string | null; latest?: string | null; onChange: (ends: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(0);
  const [asking, setAsking] = useState(false);
  const [day, setDay] = useState("");
  const still = useReducedMotion();
  const form = useId();
  const choices = LASTS.map(({ days, label }) => ({ label, at: endOfDay(now + days * DAY_MS) })).filter(({ at }) => latest === null || Date.parse(at) < Date.parse(latest));
  const shown = value ?? latest;
  const show = (next: boolean) => {
    // Each time it opens it is as the key is, and not as it was left.
    if (next) {
      const at = Date.now();
      setNow(at);
      setAsking(value !== null && !LASTS.some(({ days }) => endOfDay(at + days * DAY_MS) === value));
      setDay(value ? dayValue(Date.parse(value)) : "");
    }
    setOpen(next);
  };
  const pick = (ends: string | null) => {
    setOpen(false);
    onChange(ends);
  };
  const mark = (on: boolean) => (on ? <Check aria-hidden className="size-4 shrink-0" /> : null);
  const chosen = endOfDayValue(day);
  return (
    <Popover open={open} onOpenChange={show}>
      <PopoverTrigger asChild>
        <FilterButton name="No end date" chosen={shown && `Ends ${shortDay(shown)}`} aria-label={`When it ends: ${shown ? shortDay(shown) : "no end date"}`} />
      </PopoverTrigger>
      <PopoverContent sideOffset={6} aria-label="When it ends" className="w-64">
        <button type="button" aria-pressed={!asking && value === null} className={row} onClick={() => pick(null)}>
          <span className="flex-1">{latest ? "As long as allowed" : "No end date"}</span>
          {latest ? <span className="text-caption tabular-nums text-subtle-foreground">{shortDay(latest)}</span> : null}
          {mark(!asking && value === null)}
        </button>
        {choices.map(({ label, at }) => (
          <button key={label} type="button" aria-pressed={!asking && value === at} className={row} onClick={() => pick(at)}>
            <span className="flex-1">{label}</span>
            <span className="text-caption tabular-nums text-subtle-foreground">{shortDay(at)}</span>
            {mark(!asking && value === at)}
          </button>
        ))}
        <button type="button" aria-expanded={asking} aria-controls={form} className={row} onClick={() => setAsking(true)}><span className="flex-1">On a date</span>{mark(asking)}</button>
        {asking ? (
          <motion.div id={form} initial={{ opacity: 0, height: still ? "auto" : 0 }} animate={{ opacity: 1, height: "auto" }} transition={{ duration: still ? 0.12 : DURATION.morph, ease: EASE_OUT_EXPO }} className="overflow-hidden">
            {/* No form of its own: it opens from inside one. 16px on a phone, since iOS zooms the page into anything smaller. */}
            <div className="flex items-center gap-2 px-2.5 pb-2 pt-2">
              <Input type="date" aria-label="The last day it works" value={day} min={dayValue(now)} max={latest ? dayValue(Date.parse(latest)) : undefined} onChange={(event) => setDay(event.target.value)} className="h-9 min-w-0 text-[16px] md:text-[13px]" />
              <Button size="sm" variant="primary" disabled={!chosen || Date.parse(chosen) <= now || (latest !== null && day > dayValue(Date.parse(latest)))} onClick={() => pick(chosen)}>Set</Button>
            </div>
          </motion.div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

/** Which models a key may use. None chosen is every one there is to choose, which `every` says. One it has that isn't offered now is still on the list, so that it can be taken off. */
export function ModelsMenu({ options, every = "Every model", value, onChange }: { options: ReadonlyArray<KeyModel>; every?: string; value: string[] | null; onChange: (models: string[] | null) => void }) {
  const id = useId();
  const groups = [...new Set(options.map(({ group }) => group))].map((group) => ({ label: group, options: options.filter((option) => option.group === group).map(({ model, name, makes }) => ({ value: model, label: name, keywords: model, icon: <MakesIcon makes={makes} /> })) }));
  const gone = (value ?? []).filter((model) => !options.some((option) => option.model === model));
  return (
    <MultiSelect
      id={id}
      name={every}
      many="models"
      all={every}
      searchLabel="Find a model"
      values={value ?? []}
      onValuesChange={(models) => onChange(models.length > 0 ? models : null)}
      groups={gone.length > 0 ? [...groups, { label: "Not offered now", options: gone.map((model) => ({ value: model, label: model })) }] : groups}
    />
  );
}

/** What a model is called. One that isn't offered now has only its id. */
export const nameOf = (model: string, options: ReadonlyArray<KeyModel>): string => options.find((option) => option.model === model)?.name ?? model;

const never = () => () => {};

/** Whether a key is held to anything besides money. */
export const hasTerms = ({ expires_at, models }: Pick<ApiKey, "expires_at" | "models">): boolean => expires_at !== null || models !== null;

/** What a key may use and until when: "3 models until Jan 7". A long model name is what gives way. */
export function KeyAccess({ of: key, models: options, className }: { of: Pick<ApiKey, "expires_at" | "models">; models: ReadonlyArray<KeyModel>; className?: string | undefined }) {
  // How far off a day is, and which day it is, depend on where the reader is, so a server says it in UTC until the browser takes over.
  const here = useSyncExternalStore(never, () => true, () => false);
  const [only, ...more] = key.models ?? [];
  const ends = key.expires_at && endsWords(key.expires_at, here ? Date.now() : null);
  const what = only ? (more.length > 0 ? `${more.length + 1} models` : nameOf(only, options)) : key.models ? "No models" : "Every model";
  return (
    <span className={cn("flex min-w-0 gap-[0.3em]", className)}>
      <span className="truncate">{what}{ends && !ends.words.startsWith("until") ? "," : ""}</span>
      {ends ? <span className={cn("shrink-0", ends.soon && "text-caution")}>{ends.words}</span> : null}
    </span>
  );
}

/** Beside the name of a key whose last one still works: the day that one stops. The time is where the key is edited. */
export function OldKeyBadge({ of: key }: { of: Pick<ApiKey, "replaced_until"> }) {
  const here = useSyncExternalStore(never, () => true, () => false);
  return key.replaced_until ? <Badge className="hidden shrink-0 whitespace-nowrap @lg:inline-flex">Old key stops {shortDay(key.replaced_until, here ? Date.now() : null)}</Badge> : null;
}

const minute = (at: string): string => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(at));

/** What there is to know of a key and not to change. Only for what opens in the browser: the time an old key stops is the reader's own. */
export function KeyFacts({ of: key }: { of: Pick<ApiKey, "prefix" | "created_by" | "last_used_at" | "replaced_until"> }) {
  const facts: ReadonlyArray<readonly [string, ReactNode]> = [
    ["Key", <span key="prefix" className="font-mono text-[13px]">{key.prefix}…</span>],
    ...(key.created_by ? [["Made by", key.created_by] as const] : []),
    ["Last used", key.last_used_at ? shortDay(key.last_used_at) : "Never"],
    ...(key.replaced_until ? [["Old key stops", minute(key.replaced_until)] as const] : []),
  ];
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-body">
      {facts.map(([name, value]) => (
        <Fragment key={name}>
          <dt className="text-muted-foreground">{name}</dt>
          <dd className="truncate text-right">{value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

/** The line under a key's name, where there is room for one: how it starts, then who made it, or what it may use where that has no column of its own. */
export function KeyDetails({ of: key, models }: { of: Pick<ApiKey, "prefix" | "created_by" | "expires_at" | "models">; models: ReadonlyArray<KeyModel> }) {
  const terms = hasTerms(key);
  return (
    <span className="hidden min-w-0 text-caption text-muted-foreground @lg:flex">
      <span className="shrink-0 font-mono text-[11px] text-subtle-foreground">{key.prefix}…</span>
      {terms ? <span className="flex min-w-0 @4xl:hidden"><span aria-hidden className="mx-1.5">·</span><KeyAccess of={key} models={models} /></span> : null}
      {key.created_by ? <span className={cn("truncate font-mono text-[11px] text-subtle-foreground", terms && "hidden @4xl:block")}>&nbsp;· made by {key.created_by}</span> : null}
    </span>
  );
}
