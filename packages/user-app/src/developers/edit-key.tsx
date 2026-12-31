"use client";

import type { ApiKey } from "@livepeer/api-client/types";
import { Button } from "@livepeer/ui";
import { useState, type FormEvent, type ReactNode } from "react";

import { AgentLimitFields, typedLimits, typedOf, type TypedLimits } from "../connect/limit-fields";
import { useMoney } from "../shell/money";
import { EndsMenu, ModelsMenu, oldKeyWords, type KeyModel, type KeyTerms } from "./key-terms";

export interface EditKeyProps<Changed> {
  of: ApiKey;
  models: ReadonlyArray<KeyModel>;
  /** Only what was changed of its end date and models. `typed` is null for a shared key, which has a budget and no limits. */
  save: (typed: TypedLimits | null, terms: Partial<KeyTerms>) => Promise<Changed | { refused: string }>;
  onSaved: (changed: Changed) => void;
}

const same = (a: string[] | null, b: string[] | null): boolean => JSON.stringify(a && [...a].sort()) === JSON.stringify(b && [...b].sort());

/** What a key is held to: what it may spend, when it ends and which models it may use. */
export function EditKey<Changed extends object>({ of: key, models: options, save, onSaved }: EditKeyProps<Changed>) {
  const money = useMoney();
  const [expiresAt, setEnds] = useState(key.expires_at);
  const [models, setModels] = useState(key.models);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = key.spending ? typedLimits(new FormData(event.currentTarget)) : null;
    setBusy(true);
    setError(null);
    const changed = await save(typed, { ...(expiresAt === key.expires_at ? {} : { expiresAt }), ...(same(models, key.models) ? {} : { models }) }).catch(() => ({ refused: "The key wasn’t changed. Try again." }));
    setBusy(false);
    if ("refused" in changed) setError(changed.refused as string);
    else onSaved(changed);
  };
  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {key.spending ? <AgentLimitFields month={typedOf(key.spending.limit_credits, money)} day={typedOf(key.spending.daily_limit_credits, money)} ownerPays={money.ownerPays} creditsPerUsd={money.creditsPerUsd} /> : null}
      <div className="divide-y divide-hairline border-y border-hairline">
        <Rule name="End date"><EndsMenu value={expiresAt} onChange={setEnds} /></Rule>
        <Rule name="Models"><ModelsMenu options={options} value={models} onChange={setModels} /></Rule>
      </div>
      {key.replaced_until ? <p className="text-caption text-muted-foreground">{oldKeyWords(key.replaced_until)}</p> : null}
      {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
      <Button type="submit" variant="primary" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
    </form>
  );
}

function Rule({ name, children }: { name: string; children: ReactNode }) {
  return <div className="flex items-center justify-between gap-4 py-2.5"><span className="text-caption font-medium">{name}</span>{children}</div>;
}
