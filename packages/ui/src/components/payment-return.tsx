"use client";

import { useEffect, useState, type ReactNode } from "react";

import { Button } from "./button";
import { StatusPill, type StatusPillProps } from "./status-pill";

/** Where a payment has got to. `adding` is paid and on its way, and `needs_person` is paid and stuck. */
export interface ReturnedPayment {
  state: "unpaid" | "expired" | "adding" | "added" | "needs_person";
  /** What was paid, as it is shown. */
  amount: string;
}
interface Words {
  status: string;
  note: ReactNode;
}

export interface PaymentReturnProps {
  id: string;
  /** Null when there is no such payment. One that fails is just asked again. */
  read: (id: string) => Promise<ReturnedPayment | null>;
  words: { adding: Words; added: Words; needsPerson: Words; missing: Words };
  close: (state: ReturnedPayment["state"] | "missing") => void;
}

const ASK_MS = 2000;
/** How long adding a payment takes when all is well, with room to spare. */
const LONG_MS = 30_000;
/** Paid for, and nothing more will happen by itself. */
const SETTLED: ReadonlySet<string> = new Set(["added", "needs_person", "unpaid", "expired"]);
const UNPAID: Words = { status: "This wasn\u2019t paid", note: "Nothing was charged." };

/** What became of a payment someone has just come back from Stripe's page after, asked again until it is settled. */
export function PaymentReturn({ id, read, words, close }: PaymentReturnProps) {
  const [payment, setPayment] = useState<ReturnedPayment | "missing" | null>(null);
  const [long, setLong] = useState(false);
  const state = payment === "missing" ? payment : (payment?.state ?? "adding");
  const settled = state === "missing" || SETTLED.has(state);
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

  const said: Words = state === "missing" ? words.missing : state === "added" ? words.added : state === "needs_person" ? words.needsPerson : state === "adding" ? words.adding : UNPAID;
  const tone: StatusPillProps["tone"] = state === "adding" ? "waiting" : state === "added" ? "done" : "stopped";
  return (
    <div className="flex flex-col items-center text-center text-[13px]">
      {/* The space is kept, so nothing moves when the amount is read. */}
      <p className="h-11 text-[36px] font-semibold leading-[44px] tabular-nums tracking-[-0.02em]">{payment && payment !== "missing" ? payment.amount : null}</p>
      <div className="mt-4"><StatusPill tone={tone}>{said.status}</StatusPill></div>
      <p className="mt-3 text-muted-foreground">{state === "adding" && long ? "This is taking longer than usual. Your payment is safe and will be added by itself, so you can close this." : said.note}</p>
      {settled ? <Button variant="primary" className="mt-5 w-full" onClick={() => close(state)}>Done</Button> : null}
    </div>
  );
}
