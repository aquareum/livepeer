"use client";

import { LEAST_CARD_USD, type EthTopUp, type PayingWallet } from "@livepeer/api-client";
import { Button, Input, PillChoice, Sheet, StatusPill, useCopied } from "@livepeer/ui";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { CardMark } from "./card-mark";
import { EthMark } from "./eth-mark";
import { CARD_NOTE, openPayTab, PAY_WORDS, PayActions, type PayTab } from "./pay-tab";
import { QrCode } from "./qr-code";

export interface FundingWallet {
  /** What it has. Null when it couldn't be read. */
  has: PayingWallet | null;
  /** Whether ETH sent to it ends up paying for jobs with nobody doing anything more. */
  canAdd: boolean;
  /** Whether ETH can be bought by card. */
  byCard: boolean;
  /** Works out the ETH for an amount, and starts looking out for it. */
  choose: (amountUsd: number) => Promise<{ ok: true; topUp: EthTopUp } | { ok: false; error: string }>;
  /** Where the ETH has got to. One that fails is just asked again. */
  read: () => Promise<EthTopUp | null>;
}

const AMOUNTS = [25, 50, 100] as const;
type Amount = (typeof AMOUNTS)[number] | "other";
/** The most that can be asked for at once, as the server has it. */
const MOST = 100_000;
/** What someone typed, in whole dollars, or null while it isn't an amount. */
const wholeDollars = (typed: string): number | null => {
  const digits = typed.trim().replace(/^\$\s*/, "").replace(/,/g, "");
  return /^\d+$/.test(digits) && Number(digits) >= 1 && Number(digits) <= MOST ? Number(digits) : null;
};
const ASK_MS = 2000;
/** How long adding ETH takes when all is well, with room to spare. */
const LONG_MS = 60_000;
const NO_ANSWER = "Your instance didn\u2019t answer. Try again.";
const SAYS = { waiting: "Waiting for your ETH", arriving: "Adding your ETH", done: "Your ETH was added", reserve: "Your ETH went into the reserve" } as const;

const AFTER = { arriving: "This takes a few seconds.", done: "Jobs can spend it now.", reserve: "The reserve was short, so it is filled first. Add more ETH for jobs to spend." } as const;

function Send({ topUp: { address, send_eth, reserve_eth, usd: amount, step } }: { topUp: EthTopUp }) {
  const { copied, copy } = useCopied(address ?? "");
  const [long, setLong] = useState(false);
  useEffect(() => {
    if (step !== "arriving") return;
    const timer = setTimeout(() => setLong(true), LONG_MS);
    return () => clearTimeout(timer);
  }, [step]);
  // Once it has come the address goes, so that nobody sends it twice.
  if (step !== "waiting") {
    return (
      <div className="flex flex-col items-center text-center">
        <EthMark className="size-28" />
        <div className="mt-4"><StatusPill tone={step === "arriving" ? "waiting" : "done"}>{SAYS[step]}</StatusPill></div>
        <p className="mt-3 text-muted-foreground">{step === "arriving" && long ? "This is taking longer than usual. Your ETH is safe, and you can close this." : AFTER[step]}</p>
      </div>
    );
  }
  if (address === null) return <p className="rounded-card border border-hairline p-4">This is where the amount and the address to send it to are shown. There is no wallet here, since this instance is on sample data.</p>;
  return (
    <div className="flex flex-col items-center text-center">
      <QrCode value={address} label="Copy the wallet’s address" onPress={copy}><EthMark className="size-full" on="white" /></QrCode>
      <p className="mt-4 flex flex-wrap items-baseline justify-center gap-x-2"><span className="text-[28px] font-semibold leading-9 tabular-nums tracking-[-0.03em]">{send_eth} ETH</span>{reserve_eth ? null : <span className="text-[15px] text-muted-foreground">about ${amount}</span>}</p>
      {reserve_eth ? <p className="mt-1 text-muted-foreground">About ${amount} for jobs, and {reserve_eth} ETH the network asks you to keep in reserve.</p> : null}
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
export function AddEth({ wallet: { byCard, choose, read }, open, close }: { wallet: FundingWallet; open: boolean; close: () => void }) {
  const [choice, setChoice] = useState<Amount>(50);
  const [other, setOther] = useState("");
  const amount = choice === "other" ? wholeDollars(other) : choice;
  const [topUp, setTopUp] = useState<EthTopUp | null>(null);
  /** The tab it is being paid for in. Null for someone who sends ETH. */
  const [tab, setTab] = useState<PayTab | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Which opening of the sheet an answer is for, so that one that comes after it was closed isn't shown in the next. */
  const opening = useRef(0);
  const following = open && topUp !== null && (topUp.address !== null || tab !== null) && !OVER.has(topUp.step);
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
    setTab(null);
    setBusy(false);
    setError(null);
  };
  const go = async (way: "card" | "eth") => {
    if (amount === null || (way === "card" && amount < LEAST_CARD_USD)) return;
    const paying = way === "card" ? openPayTab() : null;
    const mine = opening.current;
    setBusy(true);
    setError(null);
    const result = await choose(amount).catch(() => ({ ok: false as const, error: NO_ANSWER }));
    if (mine !== opening.current) {
      paying?.close();
      return;
    }
    setBusy(false);
    if (!result.ok) {
      paying?.close();
      setError(result.error);
      return;
    }
    const { card_url: url } = result.topUp;
    if (paying && url) setTab(paying.go(url));
    else paying?.close();
    setTopUp(result.topUp);
  };
  return (
    <Sheet open={open} onOpenChange={(now) => !now && shut()} title="Add ETH" description={topUp ? undefined : "It goes into the wallet that pays for your jobs."}>
      <div className="text-[13px]">
        {topUp ? (
          <>
            {tab && topUp.step === "waiting" && topUp.card_url ? (
              <div className="flex flex-col items-center text-center">
                <CardMark className="size-28" />
                <p className="text-[17px] font-semibold leading-6 tracking-[-0.014em]">{PAY_WORDS[tab].title}</p>
                <p className="mt-1 text-balance text-muted-foreground">{PAY_WORDS[tab].about}</p>
                <div className="my-5"><StatusPill>{SAYS.waiting}</StatusPill></div>
                <PayActions tab={tab} url={topUp.card_url} sendInstead={() => setTab(null)} />
              </div>
            ) : <Send topUp={topUp} />}
            {OVER.has(topUp.step) || (topUp.address === null && tab === null) ? <Button variant="primary" className="mt-5 w-full" onClick={shut}>Done</Button> : null}
          </>
        ) : (
          <form onSubmit={(event: FormEvent) => { event.preventDefault(); void go(byCard ? "card" : "eth"); }}>
            <PillChoice<Amount> legend="How much to add" options={[...AMOUNTS.map((value) => ({ value, label: `$${value}` })), { value: "other", label: "Other" }]} value={choice} onValueChange={setChoice} />
            {choice === "other" ? (
              <div className="relative mt-2.5">
                {/* So that nobody takes it for an amount of ETH. */}
                <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">$</span>
                <Input aria-label="Amount in whole dollars" value={other} onChange={(event) => setOther(event.target.value)} inputMode="numeric" placeholder="Any amount" autoFocus className="pl-7" />
              </div>
            ) : null}
            {choice === "other" && other.trim() !== "" && amount === null ? <p role="status" className="mt-2 text-muted-foreground">Type a whole number of dollars, up to ${MOST.toLocaleString("en-US")}.</p> : null}
            {byCard && amount !== null && amount < LEAST_CARD_USD ? <p role="status" className="mt-2 text-muted-foreground">The least you can buy by card is ${LEAST_CARD_USD}.</p> : null}
            {byCard ? (
              <>
                <Button type="submit" variant="primary" className="mt-4 w-full" disabled={busy || amount === null || amount < LEAST_CARD_USD}>Pay by card<ArrowUpRight /></Button>
                <Button variant="ghost" className="mt-1.5 w-full" disabled={busy || amount === null} onClick={() => void go("eth")}>I already have ETH</Button>
                <p className="mt-2 text-balance text-center text-muted-foreground">{CARD_NOTE}</p>
              </>
            ) : <Button type="submit" variant="primary" className="mt-4 w-full" disabled={busy || amount === null}>Continue</Button>}
            {error ? <p role="alert" className="mt-3 text-destructive">{error}</p> : null}
          </form>
        )}
      </div>
    </Sheet>
  );
}
