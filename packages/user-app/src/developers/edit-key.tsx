"use client";

import type { KeyRules } from "@livepeer/api-client";
import type { ApiKey } from "@livepeer/api-client/types";
import { answered, Button, cn, Field, Input } from "@livepeer/ui";
import { ChevronRight } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";

import { AgentLimitFields, typedLimits, typedOf, type TypedLimits } from "../connect/limit-fields";
import { useMoney } from "../shell/money";
import { dollars, dollarsOf } from "./dollars";
import { allowedOf, everyModel } from "./key-rules";
import { EndsMenu, KeyFacts, ModelsMenu, nameOf, type KeyModel, type KeyTerms } from "./key-terms";

export interface EditKeyProps<Changed> {
  of: ApiKey;
  models: ReadonlyArray<KeyModel>;
  /** What everyone's own keys are held to. Null for a shared key, which isn't. */
  rules: KeyRules | null;
  /** Only what was changed. `typed` is null for a shared key, which has a budget instead. */
  save: (typed: Partial<TypedLimits> | null, terms: Partial<KeyTerms>, addUsd: number | null) => Promise<Changed | { refused: string }>;
  onSaved: (changed: Changed) => void;
  /** What only a shared key has: a budget that can be added to, and somewhere its app is told what has ended. */
  shared?: { budget: { spent: number; granted: number } | null; notices: { words: string; failing: boolean; open: () => void } };
}

const same = (a: string[] | null, b: string[] | null): boolean => JSON.stringify(a && [...a].sort()) === JSON.stringify(b && [...b].sort());

/** Everything about a key in one place: what it may spend, when it ends, which models it may use, and what there is to know of it. */
export function EditKey<Changed extends object>({ of: key, models: every, rules, save, onSaved, shared }: EditKeyProps<Changed>) {
  const money = useMoney();
  // As the fields show them, which rounds: a limit is only sent when it was typed over.
  const month = typedOf(key.spending?.limit_credits ?? null, money);
  const day = typedOf(key.spending?.daily_limit_credits ?? null, money);
  // What a rule decides is shown as not chosen, since it isn't this key's own.
  const ownEnd = key.expires_at === key.ends_by ? null : key.expires_at;
  const ownModels = rules?.models && same(key.models, rules.models) ? null : key.models;
  const options = allowedOf(every, rules);
  const [expiresAt, setEnds] = useState(ownEnd);
  const [models, setModels] = useState(ownModels);
  const [amount, setAmount] = useState("");
  const addUsd = dollarsOf(amount);
  const mistyped = amount.trim() !== "" && addUsd === null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const limits = key.spending ? typedLimits(new FormData(event.currentTarget)) : null;
    // Each by itself: the month's may be the owners' rule, and sending that would make it this key's own.
    const typed = limits && { inCredits: limits.inCredits, ...(limits.month === month ? {} : { month: limits.month }), ...(limits.day === day ? {} : { day: limits.day }) };
    setBusy(true);
    setError(null);
    const changed = await answered(save(typed, { ...(expiresAt === ownEnd ? {} : { expiresAt }), ...(same(models, ownModels) ? {} : { models }) }, addUsd)).catch(() => ({ refused: "The key wasn’t changed. Try again." }));
    setBusy(false);
    if ("refused" in changed) setError(changed.refused as string);
    else onSaved(changed);
  };
  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {key.spending ? <AgentLimitFields month={month} day={day} inCredits={money.inCredits} creditsPerUsd={money.creditsPerUsd} most={rules?.limitCredits ?? null} /> : null}
      {shared ? (
        <Field label="Add to its budget" hint={shared.budget ? `${dollars(shared.budget.spent)} of ${dollars(shared.budget.granted)} is spent. What you add comes out of your funding.` : "It comes out of your funding."}>
          <Input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" placeholder="Amount in dollars" />
        </Field>
      ) : null}
      <div className="divide-y divide-hairline border-y border-hairline">
        <Rule name="End date"><EndsMenu value={expiresAt} latest={key.ends_by} onChange={setEnds} /></Rule>
        <Rule name="Models" more={(models ?? rules?.models)?.map((model) => nameOf(model, every)).join(", ")}><ModelsMenu options={options} every={everyModel(rules)} value={models} onChange={setModels} /></Rule>
        {shared ? (
          <button type="button" onClick={shared.notices.open} className="flex min-h-14 w-full items-center gap-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="flex-1 text-body font-medium">Notices</span>
            <span className={cn("min-w-0 truncate text-body", shared.notices.failing ? "text-destructive" : "text-muted-foreground")}>{shared.notices.words}</span>
            <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          </button>
        ) : null}
      </div>
      <KeyFacts of={key} />
      {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
      <Button type="submit" variant="primary" disabled={busy || mistyped}>{busy ? "Saving…" : addUsd === null ? "Save" : `Save and add ${dollars(addUsd)}`}</Button>
    </form>
  );
}

function Rule({ name, more, children }: { name: string; more?: string | undefined; children: ReactNode }) {
  return (
    <div className="py-2.5">
      <div className="flex items-center justify-between gap-4"><span className="text-body font-medium">{name}</span>{children}</div>
      {more ? <p className="pb-1 pt-1.5 text-body text-muted-foreground">{more}</p> : null}
    </div>
  );
}
