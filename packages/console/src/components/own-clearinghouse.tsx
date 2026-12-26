"use client";

import type { ClearinghouseFunds, ClearinghouseTakingBack } from "@livepeer/api-client";
import { Badge, Button, Sheet } from "@livepeer/ui";
import { ChevronDown, Landmark } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { useOperatorCan } from "../shell/role";
import { Copyable } from "./copyable";
import { Panel } from "./parts";
import { Unfold } from "./unfold";
import { When } from "./when";

export interface OwnClearinghouseProps {
  /** Where one is set up, or null when it can't be from here. */
  setUp: { href: string; begun: boolean } | null;
  /** The wallet of the one that pays for this instance's jobs. Null when there is none that setup made. */
  address: string | null;
  takingBack: ClearinghouseTakingBack | null;
  /** What the wallet has set aside, read when Manage is opened. */
  readFunds: () => Promise<ClearinghouseFunds>;
}

const never = () => () => {};

/** What is happening with ETH someone asked for back, so that nobody has to remember to finish it. */
function TakingBack({ eth, ready_at, done }: ClearinghouseTakingBack) {
  // Whether it is time is the reader's clock's to say, once there is one.
  const ready = useSyncExternalStore(never, () => Date.parse(ready_at) <= Date.now(), () => false);
  if (done) return <>Your {eth} ETH is back in your wallet. Jobs can&rsquo;t run until you add ETH again.</>;
  if (ready) return <>Your {eth} ETH is ready. Run <code className="font-mono">./livepeer clearinghouse withdraw</code> to finish.</>;
  return <>{eth} ETH is on its way back, ready by <When at={ready_at} />. Jobs can&rsquo;t run until you add ETH again.</>;
}

function Amount({ name, amount }: { name: string; amount: ClearinghouseFunds["deposit"] | null | undefined }) {
  return (
    <div className="flex items-start justify-between gap-6 py-3">
      <dt className="text-muted-foreground">{name}</dt>
      {/* Two lines whether or not they have come, so nothing moves when they do. */}
      <dd className="h-10 shrink-0 text-right leading-5">{amount === undefined ? <span aria-hidden className="mt-1 block h-3 w-16 rounded bg-muted motion-safe:animate-pulse" /> : amount === null ? "\u2014" : <>about ${amount.usd}<span className="block font-mono text-[12px] text-muted-foreground">{amount.eth} ETH</span></>}</dd>
    </div>
  );
}

function Manage({ address, readFunds, open, close }: { address: string; readFunds: OwnClearinghouseProps["readFunds"]; open: boolean; close: () => void }) {
  // Undefined while it is read, and null when it couldn't be.
  const [funds, setFunds] = useState<ClearinghouseFunds | null | undefined>(undefined);
  const [asked, setAsked] = useState(false);
  const [back, setBack] = useState(false);
  if (open && !asked) {
    setAsked(true);
    readFunds().then(setFunds, () => setFunds(null));
  }
  return (
    <Sheet open={open} onOpenChange={(now) => { if (!now) { close(); setAsked(false); setFunds(undefined); setBack(false); } }} title="Your clearinghouse" description="It pays for each job from this wallet, on Arbitrum One.">
      <div className="flex flex-col gap-4 text-[13px]">
        <div>
          <dl className="divide-y divide-hairline"><Amount name="Ready to pay for jobs" amount={funds === null ? null : funds?.deposit} /><Amount name="Reserve, used only if that runs out" amount={funds === null ? null : funds?.reserve} /></dl>
          {funds === null ? <p role="alert" className="text-muted-foreground">Arbitrum One didn&rsquo;t answer, so the amounts aren&rsquo;t here. Close this and open it again to retry.</p> : null}
        </div>
        <div className="border-t border-hairline pt-4">
          <p className="mb-3 font-medium">Add ETH</p>
          <div className="flex flex-col gap-3"><Copyable label="1. Send it on Arbitrum One to" value={address} /><Copyable label="2. Then run in your Livepeer folder" value="./livepeer clearinghouse" /></div>
        </div>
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

/** The clearinghouse someone runs beside this instance: setting it up, and what there is to do with it afterwards. */
export function OwnClearinghouse({ setUp, address, takingBack, readFunds }: OwnClearinghouseProps) {
  const can = useOperatorCan();
  const [managing, setManaging] = useState(false);
  if (!can("manage_grants") || (!setUp && !address)) return null;
  return (
    <Panel title="Clearinghouse">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3 rounded-card border border-hairline bg-card px-4 py-3">
        <Landmark aria-hidden className="size-5 shrink-0" strokeWidth={1.75} />
        <div className="min-w-0 flex-1 basis-52">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium">{setUp ? "Set up your clearinghouse" : <>Your clearinghouse<Badge className="whitespace-nowrap">Self-hosted</Badge></>}</p>
          <p role={takingBack ? "status" : undefined} className="text-[12px] leading-[17px] text-muted-foreground">
            {setUp ? "It pays for each job from a wallet on your server. Until you have one, this instance runs on sample data." : takingBack ? <TakingBack {...takingBack} /> : "You run it. It pays for each job from your wallet."}
          </p>
        </div>
        {setUp ? <Button size="sm" variant="primary" asChild><a href={setUp.href}>{setUp.begun ? "Continue" : "Set up"}</a></Button> : <Button size="sm" variant="outline" onClick={() => setManaging(true)}>Manage</Button>}
      </div>
      {address ? <Manage address={address} readFunds={readFunds} open={managing} close={() => setManaging(false)} /> : null}
    </Panel>
  );
}
