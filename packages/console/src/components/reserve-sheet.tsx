"use client";

import type { ClearinghouseTakingBack, PayingWallet } from "@livepeer/api-client";
import { answered, Button, Sheet } from "@livepeer/ui";
import { ArrowUpFromLine, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";

import { usd } from "./format";

type Answer = { ok: true } | { ok: false; error: string };

/** Taking the ETH back from the console, and starting payments again. */
export interface TakeBack {
  take: () => Promise<Answer>;
  start: () => Promise<Answer>;
  /** How it stands now. The page is told when that has changed. */
  read: () => Promise<ClearinghouseTakingBack | null>;
}

const NO_ANSWER: Answer = { ok: false, error: "Your instance didn\u2019t answer. Try again." };
const ASK_MS = 3000;

function Line({ name, eth, dollars, strong = false }: { name: string; eth: string; dollars: number; strong?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-6 py-3">
      <dt className={strong ? "font-medium" : "text-muted-foreground"}>{name}</dt>
      <dd className={`text-right leading-5 tabular-nums ${strong ? "font-medium" : ""}`}>{eth} ETH<span className="block text-[12px] font-normal text-muted-foreground">about ${Math.round(dollars).toLocaleString("en-US")}</span></dd>
    </div>
  );
}

/** The sum of two amounts of ETH to four places, without a float's rounding. */
export const sumEth = (a: string, b: string): string => ((Math.round(Number(a) * 10_000) + Math.round(Number(b) * 10_000)) / 10_000).toFixed(4);

/** The reserve, and taking everything back out. All of it, since the network can't give back a part. */
export function ReserveSheet({ wallet, take, open, close }: { wallet: PayingWallet; take: TakeBack["take"]; open: boolean; close: () => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shut = () => {
    close();
    setAsking(false);
    setError(null);
  };
  const go = async () => {
    setBusy(true);
    setError(null);
    const answer = await answered(take()).catch(() => NO_ANSWER);
    setBusy(false);
    if (answer.ok) shut();
    else setError(answer.error);
  };
  return (
    <Sheet open={open} onOpenChange={(now) => !now && shut()} title={asking ? "Take your ETH back?" : "Reserve"} description={asking ? "Jobs stop right away, for everyone, until you start payments again." : "ETH the network asks you to keep aside. Its size decides how big a single job can be."}>
      <div className="text-[13px]">
        {asking ? (
          <>
            <dl className="divide-y divide-hairline">
              <Line name="Left for jobs" eth={wallet.eth} dollars={wallet.usd} />
              <Line name="Reserve" eth={wallet.reserve_eth} dollars={wallet.reserve_usd} />
              <Line strong name="You get back" eth={sumEth(wallet.eth, wallet.reserve_eth)} dollars={wallet.usd + wallet.reserve_usd} />
            </dl>
            <p className="mt-1 text-muted-foreground">It all comes back at once. You can put some back in afterwards.</p>
            <p className="mt-2 text-muted-foreground">The network holds it for about two days, and you can change your mind until then. It comes back to this instance&rsquo;s wallet. To move it on, open that wallet with the key you saved.</p>
            <Button variant="destructive" className="mt-4 w-full" disabled={busy} onClick={() => void go()}>{busy ? "Stopping jobs\u2026" : "Stop jobs and take it back"}</Button>
            <Button variant="ghost" className="mt-2 w-full" disabled={busy} onClick={shut}>Keep it here</Button>
            {error ? <p role="alert" className="mt-3 text-destructive">{error}</p> : null}
          </>
        ) : (
          <>
            <p className="text-[28px] font-semibold leading-9 tabular-nums tracking-[-0.03em]">{wallet.reserve_eth} ETH</p>
            <p className="text-muted-foreground">{wallet.largest_usd === 0 ? "There isn\u2019t enough of it for jobs to run." : `Covers jobs up to about ${usd(wallet.largest_usd)} each.`}</p>
            <button type="button" onClick={() => setAsking(true)} className="mt-5 flex w-full items-center gap-3 rounded-card border border-hairline px-4 py-3.5 text-left outline-none hover:bg-hover focus-visible:ring-1 focus-visible:ring-ring">
              <ArrowUpFromLine aria-hidden className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.75} />
              <span className="min-w-0 flex-1"><span className="block font-medium leading-5">Take your ETH back</span><span className="block leading-5 text-muted-foreground">Everything, in about two days. Jobs stop.</span></span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}

/** Starts payments again after ETH was asked for back. It also keeps asking while the network hasn't been told yet. */
export function StartAgain({ step, back: { start, read } }: { step: ClearinghouseTakingBack["step"]; back: TakeBack }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const moving = step === "asked" || step === "starting";
  useEffect(() => {
    if (!moving) return;
    let left = false;
    let timer = setTimeout(async function ask() {
      await read().catch(() => null);
      if (!left) timer = setTimeout(ask, ASK_MS);
    }, ASK_MS);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [moving, read]);
  const go = async () => {
    setBusy(true);
    setError(null);
    const answer = await answered(start()).catch(() => NO_ANSWER);
    setBusy(false);
    if (!answer.ok) setError(answer.error);
  };
  if (step === "starting") return null;
  return (
    <div className="flex flex-col items-end gap-1">
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void go()}>{busy ? "Starting\u2026" : "Start payments again"}</Button>
      {error ? <p role="alert" className="max-w-60 text-right text-[12px] leading-4 text-destructive">{error}</p> : null}
    </div>
  );
}
