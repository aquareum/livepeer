"use client";

import type { KeyRules } from "@livepeer/api-client";
import { answered, Button, Field, FilterButton, Input, Popover, PopoverContent, PopoverTrigger } from "@livepeer/ui";
import { Check } from "lucide-react";
import { useState, type FormEvent } from "react";

import { typedOf } from "../connect/limit-fields";
import { useMoney, type Money } from "../shell/money";
import { DAY_MS } from "./key-ends";
import { ModelsMenu, nameOf, type KeyModel } from "./key-terms";

/** The models someone may choose from for a key of their own. One that is allowed and isn't offered now is left out. */
export const allowedOf = (options: ReadonlyArray<KeyModel>, rules: KeyRules | null): ReadonlyArray<KeyModel> => (rules?.models ? options.filter(({ model }) => rules.models?.includes(model)) : options);
export const everyModel = (rules: KeyRules | null): string => (rules?.models ? "Every allowed model" : "Every model");
/** When a key made at a moment has to end, by the rules. */
export const latestFrom = (at: number, { maxDays }: KeyRules): string | null => (maxDays === null ? null : new Date(at + maxDays * DAY_MS).toISOString());
export const hasPassed = (at: string | null): boolean => at !== null && Date.parse(at) <= Date.now();
export const hasRules = ({ maxDays, limitCredits, models }: KeyRules): boolean => maxDays !== null || limitCredits !== null || models !== null;

const SPANS = [{ days: 7, label: "7 days" }, { days: 30, label: "30 days" }, { days: 90, label: "90 days" }, { days: 365, label: "A year" }];
const spanOf = (days: number): string => SPANS.find((span) => span.days === days)?.label.toLowerCase() ?? `${days} days`;

/** The rules in one sentence, for whoever makes a key: "It can spend up to $50 a month, last 90 days and use 3 models." */
export function rulesWords(rules: KeyRules, models: ReadonlyArray<KeyModel>, { amount }: Pick<Money, "amount">): string {
  const parts = [
    ...(rules.limitCredits === null ? [] : [`spend up to ${amount(rules.limitCredits)} a month`]),
    ...(rules.maxDays === null ? [] : [`last ${spanOf(rules.maxDays)}`]),
    ...(rules.models === null ? [] : [`use ${rules.models.length === 1 ? nameOf(rules.models[0] ?? "", models) : `${rules.models.length} models`}`]),
  ];
  return parts.length === 0 ? "" : `It can ${new Intl.ListFormat("en").format(parts)}.`;
}

/** The rules as someone chose them. `month` is as it was typed, in dollars or credits, and null when it wasn't typed over. */
export interface TypedKeyRules extends Pick<KeyRules, "maxDays" | "models"> {
  month: string | null;
  inDollars: boolean;
}

export interface KeyRulesSheetProps {
  rules: KeyRules;
  models: ReadonlyArray<KeyModel>;
  save: (rules: TypedKeyRules) => Promise<{ rules: KeyRules } | { refused: string }>;
  onSaved: () => void;
}

/** What everyone's own keys are held to, each left open until it is chosen. */
export function KeyRulesForm({ rules, models: options, save, onSaved }: KeyRulesSheetProps) {
  const money = useMoney();
  const { inCredits } = money;
  const before = typedOf(rules.limitCredits, money);
  const [month, setMonth] = useState(before);
  const [maxDays, setMaxDays] = useState(rules.maxDays);
  const [models, setModels] = useState(rules.models);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const saved = await answered(save({ month: month === before ? null : month, inDollars: !inCredits, maxDays, models })).catch(() => ({ refused: "The rules weren’t saved. Try again." }));
    setBusy(false);
    if ("refused" in saved) setError(saved.refused);
    else onSaved();
  };
  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      <Field label={`Most a key can spend a month (${inCredits ? "credits" : "USD"})`} hint={month.trim() === "" ? "Leave it empty for no limit." : "Keys with a limit can only make things that have a price before they start."}>
        <Input type="number" inputMode="decimal" min={inCredits ? "1" : "0.01"} step={inCredits ? "1" : "0.01"} placeholder="No limit" value={month} onChange={(event) => setMonth(event.target.value)} className="font-mono" />
      </Field>
      <div className="divide-y divide-hairline border-y border-hairline">
        <div className="py-2.5">
          <div className="flex items-center justify-between gap-4"><span className="text-body font-medium">Longest a key can last</span><DaysMenu value={maxDays} onChange={setMaxDays} /></div>
          {maxDays !== null && maxDays !== rules.maxDays ? <p className="pb-1 pt-1.5 text-body text-muted-foreground">Keys people already have get {spanOf(maxDays)} from today.</p> : null}
        </div>
        <div className="py-2.5">
          <div className="flex items-center justify-between gap-4"><span className="text-body font-medium">Models</span><ModelsMenu options={options} value={models} onChange={setModels} /></div>
          {models ? <p className="pb-1 pt-1.5 text-body text-muted-foreground">{models.map((model) => nameOf(model, options)).join(", ")}</p> : null}
        </div>
      </div>
      {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
      <Button type="submit" variant="primary" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
    </form>
  );
}

const row = "flex min-h-10 w-full items-center gap-2.5 rounded-field px-2.5 py-1.5 text-left text-body outline-none hover:bg-hover focus-visible:bg-hover";

function DaysMenu({ value, onChange }: { value: number | null; onChange: (days: number | null) => void }) {
  const [open, setOpen] = useState(false);
  const choices = [{ days: null, label: "Any length" }, ...SPANS];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><FilterButton name="Any length" chosen={value === null ? null : SPANS.find(({ days }) => days === value)?.label ?? spanOf(value)} aria-label={`Longest a key can last: ${value === null ? "any length" : spanOf(value)}`} /></PopoverTrigger>
      <PopoverContent sideOffset={6} aria-label="Longest a key can last" className="w-48">
        {choices.map(({ days, label }) => (
          <button key={label} type="button" aria-pressed={value === days} className={row} onClick={() => { setOpen(false); onChange(days); }}>
            <span className="flex-1">{label}</span>{value === days ? <Check aria-hidden className="size-4 shrink-0" /> : null}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
