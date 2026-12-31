"use client";

import type { CardLimits, CardPayment } from "@livepeer/api-client";
import { answered, Badge, Button, Input, PaymentReturn, PillChoice, Sheet, useOperationRefs } from "@livepeer/ui";
import { ArrowUpRight } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";

import { usd } from "./format";

export interface FundingByCard {
  /** What can be paid at once. Null when the clearinghouse's card payments don't answer. */
  limits: CardLimits | null;
  /** Opens the page to pay on. `requestRef` names this press, so that a repeat gives the same page. */
  start: (amountUsd: number, requestRef: string) => Promise<{ ok: true; url: string } | { ok: false; error: string }>;
  /** Where a payment has got to. One that fails is just asked again. */
  read: (id: string) => Promise<CardPayment | null>;
  /** The payment someone has just come back from, as the page's address has it. */
  returned: string | null;
}

const AMOUNTS = [25, 50, 100] as const;
type Amount = (typeof AMOUNTS)[number] | "other";
const NO_ANSWER = "Your instance didn\u2019t answer, and nothing was charged. Try again.";

/** What someone typed, in dollars and cents, or null while it isn't an amount. */
const typedDollars = (typed: string): number | null => {
  const digits = typed.trim().replace(/^\$\s*/, "").replace(/,/g, "");
  return /^\d{1,7}(\.\d{1,2})?$/.test(digits) ? Number(digits) : null;
};

/** What became of a payment someone has come back from. */
function Returned({ id, read, close }: { id: string; read: FundingByCard["read"]; close: () => void }) {
  const look = useCallback(async (payment: string) => {
    const found = await read(payment);
    return found && { state: found.state, amount: usd(found.amount.amount) };
  }, [read]);
  return (
    <PaymentReturn
      id={id}
      read={look}
      close={close}
      words={{
        adding: { status: "Adding your money", note: "This takes a few seconds." },
        added: { status: "Your money was added", note: "Jobs can spend it now." },
        needsPerson: { status: "Paid, but not added yet", note: <>Please don&rsquo;t pay again. Your clearinghouse has your payment and couldn&rsquo;t add it. Contact whoever runs it and give them this: <span className="break-all font-mono text-[12px]">{id}</span></> },
        missing: { status: "That payment wasn\u2019t found", note: "Nothing was added here. If you were charged, contact whoever runs your clearinghouse." },
      }}
    />
  );
}

/** Choose an amount, pay for it on Stripe's page, and see it added on coming back. */
export function AddByCard({ card: { limits, start, read, returned }, left, open, close }: { card: FundingByCard; /** What is left now, in dollars. */ left: number; open: boolean; close: () => void }) {
  const [back, setBack] = useState(returned);
  const [choice, setChoice] = useState<Amount>(50);
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refs = useOperationRefs();
  // Someone who presses Back on Stripe's page can be shown this one as they left it.
  useEffect(() => {
    const shown = (event: PageTransitionEvent) => event.persisted && setBusy(false);
    window.addEventListener("pageshow", shown);
    return () => window.removeEventListener("pageshow", shown);
  }, []);

  if (back) {
    return (
      <Sheet open onOpenChange={(now) => !now && setBack(null)} title="Add money">
        <Returned id={back} read={read} close={() => setBack(null)} />
      </Sheet>
    );
  }
  if (!limits) return null;
  const [least, most] = [Number(limits.min.amount), Number(limits.max.amount)];
  const fits = (value: number) => value >= least && value <= most;
  const amounts = AMOUNTS.filter(fits);
  const chosen: Amount = choice !== "other" && !fits(choice) ? (amounts[0] ?? "other") : choice;
  const typed = typedDollars(other);
  const amount = chosen !== "other" ? chosen : typed !== null && fits(typed) ? typed : null;
  const row = "flex h-11 items-center justify-between gap-4 px-4";
  const go = async (event: FormEvent) => {
    event.preventDefault();
    if (amount === null) return;
    setBusy(true);
    setError(null);
    const what = String(amount);
    const result = await answered(start(amount, refs.of(what))).catch(() => ({ ok: false as const, error: NO_ANSWER }));
    if (result.ok) {
      // Another press after coming back is another payment.
      refs.done(what);
      window.location.assign(result.url);
      return;
    }
    setBusy(false);
    setError(result.error);
  };
  return (
    <Sheet open={open} onOpenChange={(now) => !now && close()} title="Add money" description="Your clearinghouse holds it and pays for each job from it.">
      <form onSubmit={(event) => void go(event)} className="text-[13px]">
        <PillChoice<Amount> legend="How much to add" options={[...amounts.map((value) => ({ value, label: `$${value}` })), { value: "other", label: "Other" }]} value={chosen} onValueChange={setChoice} />
        {chosen === "other" ? (
          <div className="relative mt-2.5">
            <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">$</span>
            <Input aria-label="Amount in dollars" value={other} onChange={(event) => setOther(event.target.value)} inputMode="decimal" placeholder="Any amount" autoFocus className="pl-7" />
          </div>
        ) : null}
        {chosen === "other" && other.trim() !== "" && amount === null ? <p role="status" className="mt-2 text-muted-foreground">Type an amount from {usd(least)} to {usd(most)}.</p> : null}
        <dl className="mt-4 divide-y divide-hairline rounded-card border border-hairline">
          <div className={row}><dt className="text-muted-foreground">You pay</dt><dd className="tabular-nums">{amount === null ? "\u2013" : `${usd(amount)} by card`}</dd></div>
          <div className={row}><dt className="text-muted-foreground">You&rsquo;ll have</dt><dd className="tabular-nums"><span className="text-muted-foreground">{usd(left)}</span>{amount === null ? null : <><span className="text-muted-foreground"> &rarr; </span><span className="font-medium">{usd(left + amount)}</span></>}</dd></div>
        </dl>
        <Button type="submit" variant="primary" className="mt-4 w-full" disabled={busy || amount === null}>{busy ? "Opening\u2026" : <>Continue to payment<ArrowUpRight /></>}</Button>
        {error ? <p role="alert" className="mt-3 text-destructive">{error}</p> : null}
        {limits.test ? <p className="mt-3 flex items-center justify-center gap-2 text-muted-foreground"><Badge>Test</Badge>No card is charged.</p> : <p className="mt-3 text-center text-muted-foreground">You&rsquo;ll pay on Stripe&rsquo;s page and come straight back here.</p>}
      </form>
    </Sheet>
  );
}
