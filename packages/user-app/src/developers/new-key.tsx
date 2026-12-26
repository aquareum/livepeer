"use client";

import { Button, HandOver, Input, MAKING_TITLE, MakingCard, PillChoice, cn, useShownOnce } from "@livepeer/ui";
import { useState, type FormEvent } from "react";

import { useMoney } from "../shell/money";
import { KeyCutting, useCutting } from "./key-cutting";
import { KeyMark } from "./key-mark";
import { BLANK, CUT_MS } from "./key-shape";
import { dollarsOf } from "./shared-keys";
import { UseAKey, type UseAKeyProps } from "./use-a-key";

/** Who a new key belongs to: the instance, for an app with a budget of its own, or the person or workspace making it. */
export type NewKeyKind = "shared" | "own";

export interface MadeKey {
  id: string;
  prefix: string;
  secret: string;
}

export interface NewKeyProps {
  /** The kinds this person may make: one or both. */
  kinds: ReadonlyArray<NewKeyKind>;
  /** The workspace a key of one's own would belong to. Null for the person themself. */
  workspace: string | null;
  make: (kind: NewKeyKind, name: string, budgetUsd: number) => Promise<{ made: MadeKey } | { refused: string }>;
  /** A call that is ready to run. Null where the instance has no API. */
  use: Omit<UseAKeyProps, "secret" | "onCopied"> | null;
  /** `key` is the picture of the key, where it is on the screen. */
  close: (made: MadeKey | null, key: HTMLElement | null) => void;
}

const BUDGETS = [25, 50, 100, 250];
type Budget = (typeof BUDGETS)[number] | "other";

/**
 * Makes a key, where the list of them is. One half shows it, a blank until it is made and then cut. The other names it,
 * and then hands it over. After that it is on the list.
 */
export function NewKey({ kinds, workspace, make, use, close }: NewKeyProps) {
  const { ownerPays } = useMoney();
  const [kind, setKind] = useState<NewKeyKind>(kinds[0] ?? "own");
  const [name, setName] = useState("");
  const [budget, setBudget] = useState<Budget>(50);
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<MadeKey | null>(null);
  const [calling, setCalling] = useState(false);
  const once = useShownOnce(made?.secret ?? null);
  const ms = useCutting(made !== null);

  const amount = budget === "other" ? dollarsOf(other) : budget;
  const ready = name.trim() !== "" && (kind === "own" || amount !== null);
  const spends = ownerPays ? "budget" : "credits";
  const note = kind === "own" ? (workspace ? `It spends ${workspace}’s ${spends}.` : `It spends your own ${spends}, and stops if your account does.`)
    : amount === null ? "It stops once it has spent its budget. You can add more later." : `It stops once it has spent $${Number.isInteger(amount) ? amount : amount.toFixed(2)}. You can add more later.`;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    const outcome = await make(kind, name.trim(), amount ?? 0).catch(() => ({ refused: "The key wasn’t made. Try again." }));
    setBusy(false);
    if ("refused" in outcome) setError(outcome.refused);
    else setMade(outcome.made);
  };
  const leave = (key: HTMLElement | null) => {
    if (once.mayClose()) close(made, key);
  };

  return (
    <MakingCard
      label="New key"
      busy={busy}
      onClose={leave}
      picture={<span className="block w-[200px] md:w-[272px]">{made ? <KeyCutting prefix={made.prefix} name={name} ms={ms} /> : <KeyMark cuts={BLANK} name={name} className="w-full" />}</span>}
    >
      {(done) => made ? (
        <HandOver
          once={once}
          title={name}
          says="Copy it now. This is the only time it’s shown."
          after="Hidden for good. Keep your copy somewhere safe."
          loses="Not copied yet. Close anyway, and you’d have to make another."
          copyLabel="Copy key"
          onDone={done}
          above={calling && use && !once.settled ? <div className="mt-3.5 min-w-0"><UseAKey {...use} secret={made.secret} onCopied={once.keep} /></div> : null}
          // It keeps its place once it is gone, so that the button above doesn't move under the pointer.
          below={use && !calling ? <div className="mt-1.5 text-center"><Button size="sm" variant="ghost" className={once.settled ? "invisible" : undefined} onClick={() => setCalling(true)}>Copy it in a call instead</Button></div> : null}
        >
          {once.settled ? <>{made.prefix}<span aria-hidden>{"•".repeat(made.secret.length - made.prefix.length)}</span></> : <Written secret={made.secret} from={made.prefix.length} share={ms / CUT_MS} />}
        </HandOver>
      ) : (
        <form onSubmit={(event) => void submit(event)}>
          <h2 tabIndex={-1} className="sr-only">New key</h2>
          <input
            name="key-name"
            aria-label="Name"
            placeholder="Name your key"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            autoComplete="off"
            spellCheck={false}
            required
            data-first
            className={cn(MAKING_TITLE, "block w-full bg-transparent placeholder:text-subtle-foreground/75 md:pr-10")}
          />
          {kinds.length > 1 ? <PillChoice legend="What is it for?" options={[{ value: "shared", label: "An app" }, { value: "own", label: workspace ?? "Just me" }]} value={kind} onValueChange={setKind} className="mt-4" /> : null}
          {kind === "shared" ? <PillChoice<Budget> legend="Budget" options={[...BUDGETS.map((value) => ({ value, label: `$${value}` })), { value: "other", label: "Other" }]} value={budget} onValueChange={setBudget} className="mt-2.5" /> : null}
          {kind === "shared" && budget === "other" ? <Input aria-label="Budget in dollars" value={other} onChange={(event) => setOther(event.target.value)} inputMode="decimal" placeholder="Budget in dollars" autoFocus className="mt-2.5" /> : null}
          <p className="mt-3 text-[13px] text-muted-foreground">{note}</p>
          {error ? <p role="alert" className="mt-2 text-[13px] text-destructive">{error}</p> : null}
          <Button type="submit" size="lg" variant="primary" className="mt-5 w-full" disabled={!ready || busy}>{busy ? "Making…" : "Make key"}</Button>
        </form>
      )}
    </MakingCard>
  );
}

/** The key in words, which appear as it is cut. Its first letters are known, and the rest follow. */
function Written({ secret, from, share }: { secret: string; from: number; share: number }) {
  if (share >= 1) return <span className="select-all">{secret}</span>;
  const to = from + Math.floor((secret.length - from) * share);
  return <span aria-hidden>{secret.slice(0, to)}<span className="opacity-15">{"•".repeat(secret.length - to)}</span></span>;
}
