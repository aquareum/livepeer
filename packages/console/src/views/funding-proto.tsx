"use client";

import { Button, PillChoice, Sheet } from "@livepeer/ui";
import { Coins, Landmark, Plus, Users } from "lucide-react";
import { useEffect, useState } from "react";

import { usd } from "../components/format";
import { ConsolePage } from "../components/parts";
import { SettingRow } from "../components/setting-row";
import { SpendBadge } from "../components/spend-state";
import { BalanceNow } from "../shell/balance";

/** A design prototype with sample figures, shown on no page. It is replaced by the real Funding page once the design is agreed. */
const ETH = 2000;
const LEFT = 12;

export function FundingProto() {
  const [open, setOpen] = useState(false);
  const [add, setAdd] = useState(25);
  useEffect(() => setOpen(new URLSearchParams(location.search).get("sheet") === "eth"), []);
  const row = "flex h-11 items-center justify-between px-4";
  return (
    <ConsolePage title="Funding" description="What you pay the network for jobs. What customers pay you doesn’t refill it." sources={[]}>
      <BalanceNow standing={{ left_usd: LEFT, funded_usd: 20, state: "at_risk", risk: "pace", days_left: 3 }} />
      <section className="mb-4 rounded-card border border-hairline bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <div>
            <p className="flex min-h-5 items-center gap-2 text-[13px] text-muted-foreground">Left to pay the network<SpendBadge state="at_risk" /></p>
            <p className="mt-1 text-[36px] font-semibold leading-[44px] tabular-nums tracking-[-0.02em]">{usd(LEFT)}</p>
          </div>
          <Button variant="primary" onClick={() => setOpen(true)}><Plus />Add ETH</Button>
        </div>
        <p className="mt-4 text-[13px] text-muted-foreground">Spent <span className="text-foreground">$8.00</span></p>
        <p role="status" className="mt-3 text-[13px]">Add ETH before it runs out, or jobs will stop.</p>
      </section>
      <div className="mb-6 divide-y divide-hairline rounded-card border border-hairline bg-card">
        <SettingRow icon={Coins} title="$15.00 more is ready to use" about="You’ve already paid this in as ETH. Jobs can’t spend it until you allow it." action={<Button size="sm" variant="outline">Use it</Button>} />
        <SettingRow icon={Users} title="Starting budget" about="Each new person gets this much to spend, once, when they first sign in. You do too." value={<span className="font-mono">$2.00</span>} action={<Button size="sm" variant="outline">Change</Button>} />
        <SettingRow icon={Landmark} title="Reserve" about="ETH the network asks you to keep aside, which you can take back. It covers jobs up to about $0.80 each." value={<span className="font-mono">0.0500 ETH</span>} />
      </div>
      <Sheet open={open} onOpenChange={setOpen} title="Add ETH" description="Choose an amount, then approve it in your own wallet, such as MetaMask.">
        <div className="text-[13px]">
          <PillChoice legend="How much to add" options={[25, 50, 100, 250].map((value) => ({ value, label: `$${value}` }))} value={add} onValueChange={setAdd} />
          <dl className="mt-4 divide-y divide-hairline rounded-card border border-hairline">
            <div className={row}><dt className="text-muted-foreground">You pay</dt><dd className="tabular-nums">{(Math.ceil((add / ETH) * 1e4) / 1e4).toFixed(4)} ETH on Arbitrum One</dd></div>
            <div className={row}><dt className="text-muted-foreground">Left to pay the network</dt><dd className="tabular-nums"><span className="text-muted-foreground">{usd(LEFT)} &rarr; </span><span className="font-medium">{usd(LEFT + add)}</span></dd></div>
          </dl>
          <Button variant="primary" className="mt-4 w-full">Connect wallet</Button>
        </div>
      </Sheet>
    </ConsolePage>
  );
}
