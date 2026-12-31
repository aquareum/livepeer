"use client";

import type { Makes } from "@livepeer/api-client/makes";
import type { ApiKey } from "@livepeer/api-client/types";
import { DURATION, EASE_OUT_EXPO, FilterButton, Input, MakesIcon, MultiSelect, Popover, PopoverContent, PopoverTrigger, Button } from "@livepeer/ui";
import { Check } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useId, useState, useSyncExternalStore } from "react";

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

/** When a key stops by itself: never, after one of a few spans, or on a day, which the same surface grows to ask for. */
export function EndsMenu({ value, onChange }: { value: string | null; onChange: (ends: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(0);
  const [asking, setAsking] = useState(false);
  const [day, setDay] = useState("");
  const still = useReducedMotion();
  const form = useId();
  const choices = LASTS.map(({ days, label }) => ({ label, at: endOfDay(now + days * DAY_MS) }));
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
        <FilterButton name="No end date" chosen={value && `Ends ${shortDay(value)}`} aria-label={`When it ends: ${value ? shortDay(value) : "no end date"}`} />
      </PopoverTrigger>
      <PopoverContent sideOffset={6} aria-label="When it ends" className="w-64">
        <button type="button" aria-pressed={!asking && value === null} className={row} onClick={() => pick(null)}><span className="flex-1">No end date</span>{mark(!asking && value === null)}</button>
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
              <Input type="date" aria-label="The last day it works" value={day} min={dayValue(now)} onChange={(event) => setDay(event.target.value)} className="h-9 min-w-0 text-[16px] md:text-[13px]" />
              <Button size="sm" variant="primary" disabled={!chosen || Date.parse(chosen) <= now} onClick={() => pick(chosen)}>Set</Button>
            </div>
          </motion.div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

/** Which models a key may use. None chosen is every one. One it has that isn't offered now is still on the list, so that it can be taken off. */
export function ModelsMenu({ options, value, onChange }: { options: ReadonlyArray<KeyModel>; value: string[] | null; onChange: (models: string[] | null) => void }) {
  const id = useId();
  const groups = [...new Set(options.map(({ group }) => group))].map((group) => ({ label: group, options: options.filter((option) => option.group === group).map(({ model, name, makes }) => ({ value: model, label: name, keywords: model, icon: <MakesIcon makes={makes} /> })) }));
  const gone = (value ?? []).filter((model) => !options.some((option) => option.model === model));
  return (
    <MultiSelect
      id={id}
      name="Every model"
      many="models"
      all="Every model"
      searchLabel="Find a model"
      values={value ?? []}
      onValuesChange={(models) => onChange(models.length > 0 ? models : null)}
      groups={gone.length > 0 ? [...groups, { label: "Not offered now", options: gone.map((model) => ({ value: model, label: model })) }] : groups}
    />
  );
}

const never = () => () => {};

/** What a key on a list is held to besides money, and whether the one before it still works. Nothing for one with no such rules. */
export function KeyTermsLine({ of: key, models: options }: { of: Pick<ApiKey, "status" | "expires_at" | "models" | "replaced_until">; models: ReadonlyArray<KeyModel> }) {
  // How far off a day is, and which day it is, depend on where the reader is, so a server says it in UTC until the browser takes over.
  const here = useSyncExternalStore(never, () => true, () => false);
  if (key.status === "revoked") return null;
  const [only, ...more] = key.models ?? [];
  const ends = key.expires_at && endsWords(key.expires_at, here ? Date.now() : null);
  if (!ends && !only && !key.replaced_until) return null;
  return (
    <span className="flex flex-wrap gap-x-1.5 text-caption text-muted-foreground">
      {ends ? <span className={ends.soon ? "text-caution" : undefined}>{ends.words}</span> : null}
      {ends && only ? <span aria-hidden>·</span> : null}
      {only ? <span>{more.length > 0 ? `${more.length + 1} models` : `${options.find(({ model }) => model === only)?.name ?? only} only`}</span> : null}
      {key.replaced_until ? <span className="basis-full">Old key works until {new Intl.DateTimeFormat("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...(here ? {} : { timeZone: "UTC" }) }).format(new Date(key.replaced_until))}</span> : null}
    </span>
  );
}
