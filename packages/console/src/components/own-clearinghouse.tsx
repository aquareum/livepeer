"use client";

import type { ClearinghouseFunds, ClearinghouseTakingBack, PayingWallet } from "@livepeer/api-client";
import { Button, RaisedSurface, Sheet } from "@livepeer/ui";
import { ChevronDown, Landmark } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

import { useOperatorCan } from "../shell/role";
import { CarriesAcross, PAYMENTS_MARK, PAYMENTS_SURFACE } from "./carries-across";
import { Copyable } from "./copyable";
import { EthMark } from "./eth-mark";
import { usd } from "./format";
import { ReserveSheet, StartAgain, type TakeBack } from "./reserve-sheet";
import { SettingRow } from "./setting-row";
import { Unfold } from "./unfold";
import { When } from "./when";

export interface OwnClearinghouseProps {
  /** Where one is set up, or null when it can't be from here. */
  setUp: { href: string; begun: boolean; /** Whether nothing pays for jobs until then. */ unpaid: boolean; /** Whether the rest of the instance shows sample data until then. */ sample: boolean } | null;
  /** The wallet of the one that pays for this instance's jobs. Null when there is none that setup made. */
  address: string | null;
  takingBack: ClearinghouseTakingBack | null;
  /** What the wallet has set aside, read when Manage is opened. */
  readFunds: () => Promise<ClearinghouseFunds>;
  /** Taking the ETH back from here, and starting payments again. Null where only the server can. */
  back: TakeBack | null;
}

/** How long telling the network takes when all is well, with room to spare. */
const SLOW_MS = 60_000;
const never = () => () => {};

/** What is happening with ETH someone asked for back, so that nobody has to remember to finish it. `here` is when the instance finishes it by itself. */
function TakingBack({ step, eth, ready_at, here }: ClearinghouseTakingBack & { here: boolean }) {
  // Whether it is time is the reader's clock's to say, once there is one.
  const ready = useSyncExternalStore(never, () => ready_at !== null && Date.parse(ready_at) <= Date.now(), () => false);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (step !== "asked") return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [step]);
  if (step === "asked") return slow ? <>This is taking longer than usual, and jobs may still run until it&rsquo;s done. It carries on by itself.</> : <>Stopping jobs and asking the network for your {eth ? `${eth} ETH` : "ETH"} back. This takes a few seconds.</>;
  if (step === "starting") return <>Starting payments again. This takes a few seconds.</>;
  if (step === "back" && eth !== null) return <>{eth} ETH is back in this instance&rsquo;s wallet. Jobs can&rsquo;t run until you start payments again.</>;
  if (eth === null || ready_at === null) return <>There&rsquo;s no ETH for jobs any more, so they can&rsquo;t run until you add some.</>;
  if (ready) return here ? <>Your {eth} ETH is ready, and is on its way to this instance&rsquo;s wallet.</> : <>Your {eth} ETH is ready. Run <code className="font-mono">./livepeer clearinghouse withdraw</code> to finish.</>;
  return <>{eth} ETH is on its way back, ready by <When at={ready_at} />. Jobs can&rsquo;t run until you start payments again.</>;
}

function Amount({ name, amount }: { name: string; amount: ClearinghouseFunds["deposit"] | null | undefined }) {
  return (
    <div className="flex items-start justify-between gap-6 py-3">
      <dt className="text-muted-foreground">{name}</dt>
      {/* Two lines whether or not they have come, so nothing moves when they do. */}
      <dd className="h-10 shrink-0 text-right leading-5">{amount === undefined ? <span aria-hidden className="mt-1 block h-3 w-16 rounded bg-muted motion-safe:animate-pulse" /> : amount === null ? "\u2014" : <>about ${amount.usd}<span className="block text-[12px] tabular-nums text-muted-foreground">{amount.eth} ETH</span></>}</dd>
    </div>
  );
}

function Manage({ address, takingBack, readFunds, open, close }: { address: string; takingBack: ClearinghouseTakingBack | null; readFunds: OwnClearinghouseProps["readFunds"]; open: boolean; close: () => void }) {
  // Undefined while it is read, and null when it couldn't be.
  const [funds, setFunds] = useState<ClearinghouseFunds | null | undefined>(undefined);
  const [back, setBack] = useState(false);
  useEffect(() => {
    if (!open) return;
    let left = false;
    const show = (read: ClearinghouseFunds | null) => {
      if (!left) setFunds(read);
    };
    readFunds().then(show, () => show(null));
    return () => {
      left = true;
    };
  }, [open, readFunds]);
  return (
    <Sheet open={open} onOpenChange={(now) => { if (!now) { close(); setFunds(undefined); setBack(false); } }} title="Paying with ETH" description="Your self-hosted clearinghouse pays for each job from this wallet, on Arbitrum One.">
      <div className="flex flex-col gap-4 text-[13px]">
        <div>
          <dl className="divide-y divide-hairline"><Amount name="For jobs" amount={funds === null ? null : funds?.deposit} /><Amount name="Reserve, used only if that runs out" amount={funds === null ? null : funds?.reserve} /></dl>
          {funds === null ? <p role="alert" className="text-muted-foreground">Arbitrum One didn&rsquo;t answer, so the amounts aren&rsquo;t here. Close this and open it again to retry.</p> : null}
        </div>
        {/* What someone asked for back stays out until they say otherwise, on the server. */}
        {takingBack ? (
          <div className="border-t border-hairline pt-4">
            <p className="mb-3 font-medium">Start payments again</p>
            <div className="flex flex-col gap-3">
              <Copyable label="Run in your Livepeer folder" value="./livepeer clearinghouse" />
              <Copyable label="If the ETH has left the wallet, send it on Arbitrum One to" value={address} />
            </div>
          </div>
        ) : null}
        <div className="border-t border-hairline pt-2">
          <button type="button" aria-expanded={back} onClick={() => setBack(!back)} className="flex h-10 w-full items-center justify-between font-medium outline-none focus-visible:ring-1 focus-visible:ring-ring">Take your ETH back<ChevronDown aria-hidden className={`size-4 text-muted-foreground transition-transform ${back ? "rotate-180" : ""}`} /></button>
          <Unfold open={back}>
            <p className="mb-3 text-muted-foreground">What isn&rsquo;t spent goes back to your wallet, reserve included, in about two days. Jobs stop as soon as you ask.</p>
            <Copyable label="Run in your Livepeer folder" value="./livepeer clearinghouse withdraw" />
          </Unfold>
        </div>
      </div>
    </Sheet>
  );
}

/** In place of the money, on an instance where nothing pays for jobs yet. */
export function NoClearinghouse({ setUp }: { setUp: NonNullable<OwnClearinghouseProps["setUp"]> }) {
  const mine = useOperatorCan()("manage_grants");
  return (
    <section className="pt-2 md:pt-6">
      <CarriesAcross />
      <RaisedSurface style={PAYMENTS_SURFACE}>
        <div className="px-6 pb-6 pt-8 text-center">
          <div style={PAYMENTS_MARK} className="mx-auto size-28"><EthMark className="size-full" /></div>
          <h2 className="mt-1 text-[20px] font-semibold leading-7 tracking-[-0.016em]">{mine ? "Set up payments" : "Payments aren\u2019t set up yet"}</h2>
          <p className="mx-auto mt-1 max-w-[40ch] text-balance text-[14px] leading-5 text-muted-foreground">A service called a clearinghouse pays for each job, from a wallet on your server.{setUp.sample ? " Until it\u2019s set up, everything here runs on sample data." : mine ? " Choose an amount and send the ETH for it." : ""}</p>
          {mine ? <Button size="lg" variant="primary" className="mt-6 w-full" asChild><a href={setUp.href}>{setUp.begun ? "Continue" : "Set up"}</a></Button> : null}
        </div>
      </RaisedSurface>
    </section>
  );
}

/** The clearinghouse someone runs beside this instance, as a line among what is set: going on with it, or what there is to do with it afterwards. */
export function OwnClearinghouse({ setUp, address, takingBack, readFunds, back, wallet }: OwnClearinghouseProps & { /** What the wallet that pays has. Null when that isn't known. */ wallet: PayingWallet | null }) {
  const can = useOperatorCan();
  const [managing, setManaging] = useState(false);
  if (!can("manage_grants") || (!setUp && !address && !wallet && !takingBack)) return null;
  if (setUp) return <SettingRow icon={Landmark} title="Set up payments" about="Each job is paid for from a wallet on your server." action={<Button size="sm" variant="outline" asChild><a href={setUp.href}>{setUp.begun ? "Continue" : "Set up"}</a></Button>} />;
  const reserve = `ETH the network asks you to keep aside, which you can take back.${!wallet ? "" : wallet.largest_usd === 0 ? " There isn\u2019t enough of it for jobs to run." : ` It covers jobs up to about ${usd(wallet.largest_usd)} each.`}`;
  const manages = back ? wallet !== null : address !== null;
  const action = takingBack && back ? <StartAgain step={takingBack.step} back={back} /> : manages ? <Button size="sm" variant="outline" onClick={() => setManaging(true)}>Manage</Button> : null;
  return (
    <>
      <SettingRow icon={Landmark} title={takingBack ? "Paying with ETH" : "Reserve"} live={takingBack !== null} about={takingBack ? <TakingBack {...takingBack} here={back !== null} /> : reserve} value={wallet && !takingBack ? <span className="tabular-nums">{wallet.reserve_eth} ETH</span> : null} action={action} />
      {back ? (wallet ? <ReserveSheet wallet={wallet} take={back.take} open={managing && !takingBack} close={() => setManaging(false)} /> : null) : address ? <Manage address={address} takingBack={takingBack} readFunds={readFunds} open={managing} close={() => setManaging(false)} /> : null}
    </>
  );
}
