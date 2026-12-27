"use client";

import type { EthTopUp, PayingWallet } from "@livepeer/api-client";
import { Button, PillChoice, Sheet, StatusPill, useCopied, useOperationRefs } from "@livepeer/ui";
import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { UNCONFIRMED_ADDITION, type AddMoneyResult } from "./add-money";
import { EthMark } from "./eth-mark";
import { usd } from "./format";
import { QrCode } from "./qr-code";

export interface FundingWallet {
  /** What it has. Null when it couldn't be read. */
  has: PayingWallet | null;
  /** Whether ETH sent to it ends up paying for jobs with nobody doing anything more. */
  canAdd: boolean;
  /** Works out the ETH for an amount, and starts looking out for it. */
  choose: (amountUsd: number) => Promise<{ ok: true; topUp: EthTopUp } | { ok: false; error: string }>;
  /** Where the ETH has got to. One that fails is just asked again. */
  read: () => Promise<EthTopUp | null>;
  /** Lets jobs spend what is already set aside. */
  use: (amountUsd: number, operationRef: string) => Promise<AddMoneyResult>;
}

const AMOUNTS = [25, 50, 100, 250];
const ASK_MS = 4000;
const NO_ANSWER = "Your instance didn\u2019t answer. Try again.";
const SAYS = { waiting: "Waiting for your ETH", arriving: "Setting your ETH aside", done: "Your ETH was added", reserve: "Your ETH went into the reserve" } as const;

const AFTER = { arriving: "That takes a minute or two. You can close this.", done: "Jobs can spend it now.", reserve: "The reserve was short, so it is filled first. Add more ETH for jobs to spend." } as const;

function Send({ topUp: { address, send_eth, usd: amount, step } }: { topUp: EthTopUp }) {
  const { copied, copy } = useCopied(address ?? "");
  if (address === null) return <p className="rounded-card border border-hairline p-4">This is where the amount and the address to send it to are shown. There is no wallet here, since this instance is on sample data.</p>;
  // Once it has come the address goes, so that nobody sends it twice.
  if (step !== "waiting") {
    return (
      <div className="flex flex-col items-center text-center">
        <EthMark className="size-28" />
        <div className="mt-4"><StatusPill tone={step === "arriving" ? "waiting" : "done"}>{SAYS[step]}</StatusPill></div>
        <p className="mt-3 text-muted-foreground">{AFTER[step]}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center text-center">
      <QrCode value={address} label="Copy the wallet’s address" onPress={copy}><EthMark className="size-full" on="white" /></QrCode>
      <p className="mt-4 flex flex-wrap items-baseline justify-center gap-x-2"><span className="text-[28px] font-semibold leading-9 tabular-nums tracking-[-0.03em]">{send_eth} ETH</span><span className="text-[15px] text-muted-foreground">about ${amount}</span></p>
      <p className="mt-1 text-muted-foreground"><span className="font-medium text-foreground">Send it on Arbitrum One.</span> Any wallet or exchange that supports it works.</p>
      <div className="mt-4 flex w-full items-center gap-2 rounded-2xl border border-hairline bg-muted py-2 pl-4 pr-2 text-left">
        <code className="min-w-0 flex-1 break-all font-mono text-[12px] leading-5">{address}</code>
        <Button size="sm" variant="outline" className="bg-card" aria-label="Copy the address" onClick={copy}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy"}</Button>
      </div>
      <div className="mt-5"><StatusPill>{SAYS.waiting}</StatusPill></div>
      <p className="mt-3 text-muted-foreground">You can close this. It&rsquo;s added when it arrives.</p>
    </div>
  );
}

/** Where there is nothing more to wait for. */
const OVER: ReadonlySet<EthTopUp["step"]> = new Set(["done", "reserve"]);

/** Choose an amount, send the ETH for it, and see it arrive. */
export function AddEth({ wallet: { choose, read }, open, close }: { wallet: FundingWallet; open: boolean; close: () => void }) {
  const [amount, setAmount] = useState(50);
  const [topUp, setTopUp] = useState<EthTopUp | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Which opening of the sheet an answer is for, so that one that comes after it was closed isn't shown in the next. */
  const opening = useRef(0);
  const following = open && topUp !== null && topUp.address !== null && !OVER.has(topUp.step);
  useEffect(() => {
    if (!following) return;
    let left = false;
    let timer = setTimeout(async function ask() {
      const now = await read().catch(() => null);
      if (left) return;
      if (now) setTopUp((before) => before && { ...before, step: now.step });
      timer = setTimeout(ask, ASK_MS);
    }, ASK_MS);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [following, read]);
  const shut = () => {
    opening.current += 1;
    close();
    setTopUp(null);
    setBusy(false);
    setError(null);
  };
  const go = async () => {
    const mine = opening.current;
    setBusy(true);
    setError(null);
    const result = await choose(amount).catch(() => ({ ok: false as const, error: NO_ANSWER }));
    if (mine !== opening.current) return;
    setBusy(false);
    if (result.ok) setTopUp(result.topUp);
    else setError(result.error);
  };
  return (
    <Sheet open={open} onOpenChange={(now) => !now && shut()} title="Add ETH" description={topUp ? undefined : "It goes into the wallet that pays for your jobs."}>
      <div className="text-[13px]">
        {topUp ? (
          <>
            <Send topUp={topUp} />
            {OVER.has(topUp.step) || topUp.address === null ? <Button variant="primary" className="mt-5 w-full" onClick={shut}>Done</Button> : null}
          </>
        ) : (
          <>
            <PillChoice legend="How much to add" options={AMOUNTS.map((value) => ({ value, label: `$${value}` }))} value={amount} onValueChange={setAmount} />
            <Button variant="primary" className="mt-4 w-full" disabled={busy} onClick={() => void go()}>Continue</Button>
            {error ? <p role="alert" className="mt-3 text-destructive">{error}</p> : null}
          </>
        )}
      </div>
    </Sheet>
  );
}

/** Lets jobs spend ETH that was put in without them being let: before this page could add any, or straight to the network. */
export function UseDeposit({ use, amount, open, close }: { use: FundingWallet["use"]; amount: number; open: boolean; close: () => void }) {
  const refs = useOperationRefs();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shut = () => {
    close();
    setError(null);
  };
  const go = async () => {
    setBusy(true);
    setError(null);
    // The server didn't answer: tried again, it carries the same reference, so it is added once.
    const result = await use(amount, refs.of(String(amount))).catch((): AddMoneyResult => ({ ok: false, error: UNCONFIRMED_ADDITION }));
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    refs.done(String(amount));
    shut();
  };
  return (
    <Sheet open={open} onOpenChange={(now) => !now && shut()} title={`Let jobs use ${usd(amount)} more?`} description="It’s ETH that’s already in your wallet, so you pay nothing now. You can’t undo this.">
      <Button variant="primary" className="w-full" disabled={busy} onClick={() => void go()}>{busy ? "Adding\u2026" : `Use ${usd(amount)}`}</Button>
      {error ? <p role="alert" className="mt-3 text-[13px] text-destructive">{error}</p> : null}
    </Sheet>
  );
}
