"use client";

import type { KeyRules } from "@livepeer/api-client";
import type { FirstCall } from "@livepeer/api-client/types";
import { answered, Button, HandOver, Input, MAKING_TITLE, MakingCard, PillChoice, cn, useShownOnce } from "@livepeer/ui";
import { useState, type FormEvent } from "react";

import { useMoney } from "../shell/money";
import { FirstCallPill } from "./first-call";
import { KeyCutting, useCutting } from "./key-cutting";
import { KeyMark } from "./key-mark";
import { BLANK, CUT_MS } from "./key-shape";
import { EndsMenu, ModelsMenu, NO_TERMS, type KeyModel, type KeyTerms } from "./key-terms";
import { dollarsOf } from "./dollars";
import { typedOf } from "../connect/limit-fields";
import { allowedOf, everyModel, latestFrom } from "./key-rules";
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
  /** `amountUsd` is a shared key's budget, or the most one's own may spend in a month: null for no limit. */
  make: (kind: NewKeyKind, name: string, amountUsd: number | null, terms: KeyTerms) => Promise<{ made: MadeKey } | { refused: string }>;
  /** What it can be held to. */
  models: ReadonlyArray<KeyModel>;
  /** What everyone's own keys are held to. */
  rules: KeyRules;
  /** A call that is ready to run. Null where the instance has no API. */
  use: Omit<UseAKeyProps, "secret" | "onCopied"> | null;
  /** What the key that was made has been used for, once it has. */
  firstCall: FirstCall | null;
  /** `key` is the picture of the key, where it is on the screen. `calling` is that it was copied in a call, which is about to be run. */
  close: (made: MadeKey | null, key: HTMLElement | null, calling: boolean) => void;
}

const BUDGETS = [25, 50, 100, 250];
type Budget = (typeof BUDGETS)[number] | "other";
/** The most a key of one's own may spend in a month, in dollars or their worth in credits. It starts where an agent's does. */
const LIMITS = [5, 25, 100];
type Limit = (typeof LIMITS)[number] | "none";

/**
 * Makes a key, where the list of them is. One half shows it, a blank until it is made and then cut. The other names it,
 * and then hands it over. After that it is on the list.
 */
export function NewKey({ kinds, workspace, make, models, rules, use, firstCall, close }: NewKeyProps) {
  const { ownerPays, creditsPerUsd, figure } = useMoney();
  const most = rules.limitCredits;
  const limits = LIMITS.filter((usd) => most === null || usd * creditsPerUsd < most);
  const [kind, setKind] = useState<NewKeyKind>(kinds[0] ?? "own");
  const [name, setName] = useState("");
  const [budget, setBudget] = useState<Budget>(50);
  const [limit, setLimit] = useState<Limit>(limits[0] ?? "none");
  const [opened] = useState(() => Date.now());
  const [other, setOther] = useState("");
  const [terms, setTerms] = useState(NO_TERMS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<MadeKey | null>(null);
  const [calling, setCalling] = useState(false);
  const once = useShownOnce(made?.secret ?? null);
  const ms = useCutting(made !== null);

  const amount = budget === "other" ? dollarsOf(other) : budget;
  const ready = name.trim() !== "" && (kind === "own" || amount !== null);
  const spends = ownerPays ? "budget" : "credits";
  const worth = (usd: number) => usd * creditsPerUsd;
  const upTo = (usd: number) => (ownerPays ? `$${usd}` : figure(worth(usd)));
  const open = limit === "none" && most === null;
  const upToAll = limit === "none" ? (ownerPays ? `$${typedOf(most, { ownerPays, creditsPerUsd })}` : figure(most ?? 0)) : upTo(limit);
  const whose = workspace ? `${workspace}’s` : "your";
  const note = kind === "own" ? (open ? `It can spend all of ${whose} ${spends}.` : `It spends ${whose} ${spends}, up to ${upToAll} a month. With a limit, it can only make things that have a price before they start.`)
    : amount === null ? "It stops once it has spent its budget. You can add more later." : `It stops once it has spent $${Number.isInteger(amount) ? amount : amount.toFixed(2)}. You can add more later.`;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    const outcome = await answered(make(kind, name.trim(), kind === "shared" ? amount : limit === "none" ? null : limit, terms)).catch(() => ({ refused: "The key wasn’t made. Try again." }));
    setBusy(false);
    if ("refused" in outcome) setError(outcome.refused);
    else setMade(outcome.made);
  };
  const leave = (key: HTMLElement | null) => {
    if (once.mayClose()) close(made, key, calling && once.settled);
  };

  // A call that has no price first is refused from a key with a limit, and one to a model it may not use from any, so neither is what someone copies with it.
  const held = terms.models ?? (kind === "own" ? rules.models : null);
  const refused = use?.call && ((kind === "own" && !open && !use.call.follow) || (held && !held.includes(use.model ?? "")));
  const example = use && refused ? { ...use, call: null } : use;

  return (
    <MakingCard
      label="New key"
      busy={busy}
      onClose={leave}
      under={once.settled && (firstCall || calling) ? <FirstCallPill call={firstCall} shared={kind === "shared"} /> : null}
      picture={<span className="block w-[200px] md:w-[272px]">{made ? <KeyCutting prefix={made.prefix} name={name} ms={ms} turned={once.settled && firstCall !== null && firstCall.refused === null} /> : <KeyMark cuts={BLANK} name={name} className="w-full" />}</span>}
    >
      {(done) => made ? (
        <HandOver
          once={once}
          title={name}
          says="Copy it now. This is the only time it’s shown."
          after="Your key is ready. Keep your copy somewhere safe."
          loses="Not copied yet. Close anyway, and you’d have to make another."
          copyLabel="Copy key"
          onDone={done}
          above={calling && example && !once.settled ? <div className="mt-3.5 min-w-0"><UseAKey {...example} secret={made.secret} onCopied={once.keep} /></div> : null}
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
          {kinds.length > 1 ? <PillChoice legend="What is it for?" options={[{ value: "shared", label: "An app" }, { value: "own", label: workspace ?? "Just me" }]} value={kind} onValueChange={(next) => { setKind(next); setTerms(NO_TERMS); }} className="mt-4" /> : null}
          {kind === "shared" ? <PillChoice<Budget> legend="Budget" options={[...BUDGETS.map((value) => ({ value, label: `$${value}` })), { value: "other", label: "Other" }]} value={budget} onValueChange={setBudget} className="mt-2.5" /> : null}
          {kind === "shared" && budget === "other" ? <Input aria-label="Budget in dollars" value={other} onChange={(event) => setOther(event.target.value)} inputMode="decimal" placeholder="Budget in dollars" autoFocus className="mt-2.5" /> : null}
          {kind === "own" ? <PillChoice<Limit> legend="Most it can spend a month" options={[...limits.map((value) => ({ value, label: upTo(value) })), { value: "none", label: most === null ? "No limit" : ownerPays ? `$${Number(typedOf(most, { ownerPays, creditsPerUsd }))}` : figure(most) }]} value={limit} onValueChange={setLimit} className={kinds.length > 1 ? "mt-2.5" : "mt-4"} /> : null}
          <div className="mt-2.5 flex flex-wrap gap-2">
            <EndsMenu value={terms.expiresAt} latest={kind === "own" ? latestFrom(opened, rules) : null} onChange={(expiresAt) => setTerms({ ...terms, expiresAt })} />
            <ModelsMenu options={kind === "own" ? allowedOf(models, rules) : models} every={everyModel(kind === "own" ? rules : null)} value={terms.models} onChange={(chosen) => setTerms({ ...terms, models: chosen })} />
          </div>
          <p className="mt-3 text-[13px] text-muted-foreground">{note}</p>
          {error ? <p role="alert" className="mt-2 text-[13px] text-destructive">{error}</p> : null}
          <Button type="submit" size="lg" variant="primary" className="mt-5 w-full" disabled={!ready || busy}>{busy ? "Making…" : "Make key"}</Button>
        </form>
      )}
    </MakingCard>
  );
}

/** The key in words, which appear as it is cut. Its first letters are known, and the rest follow. */
export function Written({ secret, from, share }: { secret: string; from: number; share: number }) {
  if (share >= 1) return <span className="select-all">{secret}</span>;
  const to = from + Math.floor((secret.length - from) * share);
  return <span aria-hidden>{secret.slice(0, to)}<span className="opacity-15">{"•".repeat(secret.length - to)}</span></span>;
}
