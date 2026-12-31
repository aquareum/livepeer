"use client";

import { type EthTopUp, type PayingWallet } from "@livepeer/api-client";
import { answered, Button, Input, PillChoice, Sheet, StatusPill, useCopied } from "@livepeer/ui";
import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { BuyEth, WaysToAdd, type EthBuying } from "./buy-eth";
import { EthMark } from "./eth-mark";
import { QrCode } from "./qr-code";

export interface FundingWallet {
  /** What it has. Null when it couldn't be read. */
  has: PayingWallet | null;
  /** Whether ETH sent to it ends up paying for jobs with nobody doing anything more. */
  canAdd: boolean;
  /** How to buy ETH here. Null where nobody sells it. */
  buying: EthBuying | null;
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
const SAYS = { waiting: "Waiting for your ETH", bought: "Your ETH is on its way", arriving: "Adding your ETH", done: "Your ETH was added", reserve: "Your ETH went into the reserve" } as const;

const AFTER = { bought: "This can take a few minutes. You can close this.", arriving: "This takes a few seconds.", done: "Jobs can spend it now.", reserve: "The reserve was short, so it is filled first. Add more ETH for jobs to spend." } as const;

function Send({ topUp: { address, send_eth, reserve_eth, usd: amount, step }, bought }: { topUp: EthTopUp; /** It was bought here, so there is nothing to send. */ bought: boolean }) {
  const { copied, copy } = useCopied(address ?? "");
  const [long, setLong] = useState(false);
  useEffect(() => {
    if (step !== "arriving") return;
    const timer = setTimeout(() => setLong(true), LONG_MS);
    return () => clearTimeout(timer);
  }, [step]);
  // Once it has come the address goes, so that nobody sends it twice.
  if (step !== "waiting" || bought) {
    return (
      <div className="flex flex-col items-center text-center">
        <EthMark className="size-28" />
        <div className="mt-4"><StatusPill tone={step === "arriving" || step === "waiting" ? "waiting" : "done"}>{SAYS[step === "waiting" ? "bought" : step]}</StatusPill></div>
        <p className="mt-3 text-muted-foreground">{step === "arriving" && long ? "This is taking longer than usual. Your ETH is safe, and you can close this." : AFTER[step === "waiting" ? "bought" : step]}</p>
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
export function AddEth({ wallet: { buying, choose, read }, open, close }: { wallet: FundingWallet; open: boolean; close: () => void }) {
  const [choice, setChoice] = useState<Amount>(50);
  const [other, setOther] = useState("");
  const amount = choice === "other" ? wholeDollars(other) : choice;
  const [topUp, setTopUp] = useState<EthTopUp | null>(null);
  /** Whether they are buying it here, and have. Null for someone who sends ETH. */
  const [buy, setBuy] = useState<"buying" | "bought" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Which opening of the sheet an answer is for, so that one that comes after it was closed isn't shown in the next. */
  const opening = useRef(0);
  const following = open && topUp !== null && (topUp.address !== null || buy === "bought") && !OVER.has(topUp.step);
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
    setBuy(null);
    setBusy(false);
    setError(null);
  };
  const go = async (way: "buy" | "send") => {
    if (amount === null) return;
    const mine = opening.current;
    setBusy(true);
    setError(null);
    const result = await answered(choose(amount)).catch(() => ({ ok: false as const, error: NO_ANSWER }));
    if (mine !== opening.current) return;
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setBuy(way === "buy" && result.topUp.buy_usd !== null ? "buying" : null);
    setTopUp(result.topUp);
  };
  return (
    <Sheet open={open} onOpenChange={(now) => !now && shut()} title="Add ETH" description={topUp ? undefined : "It goes into the wallet that pays for your jobs."}>
      <div className="text-[13px]">
        {topUp ? (
          <>
            {buying && buy === "buying" && topUp.buy_usd !== null ? <BuyEth buying={buying} usd={topUp.buy_usd} bought={() => setBuy("bought")} sendInstead={() => setBuy(null)} /> : <Send topUp={topUp} bought={buy === "bought"} />}
            {OVER.has(topUp.step) || (topUp.address === null && buy === null) ? <Button variant="primary" className="mt-5 w-full" onClick={shut}>Done</Button> : null}
          </>
        ) : (
          <form onSubmit={(event: FormEvent) => { event.preventDefault(); if (!buying) void go("send"); }}>
            <PillChoice<Amount> legend="How much to add" options={[...AMOUNTS.map((value) => ({ value, label: `$${value}` })), { value: "other", label: "Other" }]} value={choice} onValueChange={setChoice} />
            {choice === "other" ? (
              <div className="relative mt-2.5">
                {/* So that nobody takes it for an amount of ETH. */}
                <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">$</span>
                <Input aria-label="Amount in whole dollars" value={other} onChange={(event) => setOther(event.target.value)} inputMode="numeric" placeholder="Any amount" autoFocus className="pl-7" />
              </div>
            ) : null}
            {choice === "other" && other.trim() !== "" && amount === null ? <p role="status" className="mt-2 text-muted-foreground">Type a whole number of dollars, up to ${MOST.toLocaleString("en-US")}.</p> : null}
            {buying ? <WaysToAdd buying={buying} usd={amount} canSend={amount !== null} busy={busy} size="md" buy={() => void go("buy")} send={() => void go("send")} /> : <Button type="submit" variant="primary" className="mt-4 w-full" disabled={busy || amount === null}>Continue</Button>}
            {error ? <p role="alert" className="mt-3 text-destructive">{error}</p> : null}
          </form>
        )}
      </div>
    </Sheet>
  );
}
