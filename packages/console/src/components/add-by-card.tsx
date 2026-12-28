"use client";

import type { CardLimits, CardPayment } from "@livepeer/api-client";
import { Badge, Button, Input, PillChoice, Sheet, StatusPill, useOperationRefs } from "@livepeer/ui";
import { ArrowUpRight } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";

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
const ASK_MS = 2000;
/** How long adding a payment takes when all is well, with room to spare. */
const LONG_MS = 30_000;
const NO_ANSWER = "Your instance didn\u2019t answer, and nothing was charged. Try again.";

/** What someone typed, in dollars and cents, or null while it isn't an amount. */
const typedDollars = (typed: string): number | null => {
  const digits = typed.trim().replace(/^\$\s*/, "").replace(/,/g, "");
  return /^\d{1,7}(\.\d{1,2})?$/.test(digits) ? Number(digits) : null;
};

/** Paid for, and nothing more will happen by itself. */
const SETTLED: ReadonlySet<CardPayment["state"]> = new Set(["added", "needs_person", "unpaid", "expired"]);

/** What became of a payment someone has come back from. */
function Returned({ id, read, close }: { id: string; read: FundingByCard["read"]; close: () => void }) {
  const [payment, setPayment] = useState<CardPayment | "missing" | null>(null);
  const [long, setLong] = useState(false);
  const settled = payment === "missing" || (payment !== null && SETTLED.has(payment.state));
  useEffect(() => {
    if (settled) {
      // Out of the address, so that reloading the page or coming back to it doesn't tell the same news again.
      window.history.replaceState(null, "", window.location.pathname);
      return;
    }
    let left = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const slow = setTimeout(() => setLong(true), LONG_MS);
    const ask = async () => {
      const now = await read(id).then((found) => found ?? ("missing" as const)).catch(() => null);
      if (left) return;
      if (now) setPayment(now);
      timer = setTimeout(() => void ask(), ASK_MS);
    };
    void ask();
    return () => {
      left = true;
      clearTimeout(timer);
      clearTimeout(slow);
    };
  }, [id, read, settled]);

  if (payment === "missing") return <Said tone="stopped" status={"That payment wasn\u2019t found"} note="Nothing was added here. If you were charged, contact whoever runs your clearinghouse." close={close} />;
  const amount = payment ? usd(payment.amount.amount) : null;
  if (payment?.state === "added") return <Said tone="done" amount={amount} status="Your money was added" note="Jobs can spend it now." close={close} />;
  if (payment?.state === "needs_person") return <Said tone="stopped" amount={amount} status="Paid, but not added yet" note={<>Please don&rsquo;t pay again. Your clearinghouse has your payment and couldn&rsquo;t add it. Contact whoever runs it and give them this: <span className="break-all font-mono text-[12px]">{id}</span></>} close={close} />;
  if (payment?.state === "unpaid" || payment?.state === "expired") return <Said tone="stopped" amount={amount} status={"This wasn\u2019t paid"} note="Nothing was charged." close={close} />;
  return <Said tone="waiting" amount={amount} status="Adding your money" note={long ? "This is taking longer than usual. Your payment is safe and will be added by itself, so you can close this." : "This takes a few seconds."} />;
}

function Said({ tone, amount = null, status, note, close }: { tone: "waiting" | "done" | "stopped"; amount?: string | null; status: string; note: ReactNode; close?: () => void }) {
  return (
    <div className="flex flex-col items-center text-center text-[13px]">
      {/* The space is kept, so nothing moves when the amount is read. */}
      <p className="h-11 text-[36px] font-semibold leading-[44px] tabular-nums tracking-[-0.02em]">{amount}</p>
      <div className="mt-4"><StatusPill tone={tone}>{status}</StatusPill></div>
      <p className="mt-3 text-muted-foreground">{note}</p>
      {close ? <Button variant="primary" className="mt-5 w-full" onClick={close}>Done</Button> : null}
    </div>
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
    const result = await start(amount, refs.of(what)).catch(() => ({ ok: false as const, error: NO_ANSWER }));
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
