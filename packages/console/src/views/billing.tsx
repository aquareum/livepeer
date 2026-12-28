"use client";

import type { BillingSettings, DataSource } from "@livepeer/api-client";
import { Button, EmptyState, Switch } from "@livepeer/ui";
import { CreditCard } from "lucide-react";
import { useState } from "react";

import { ConsolePage, Panel } from "../components/parts";
import { OwnersOnly, useOperatorCan } from "../shell/role";
import { Received, type ReceivedProps } from "./received";

export interface BillingViewProps extends ReceivedProps {
  settings: BillingSettings;
  update: (patch: Partial<BillingSettings>) => Promise<BillingSettings>;
  sources: ReadonlyArray<{ name: string; source: DataSource }>;
}

/** How the instance takes its customers' money, and what came in. */
export function BillingView({ settings: initial, update, payments, refund, sources }: BillingViewProps) {
  const can = useOperatorCan();
  const [settings, setSettings] = useState(initial);
  const [busy, setBusy] = useState(false);

  const save = async (patch: Partial<BillingSettings>) => {
    setBusy(true);
    try {
      setSettings(await update(patch));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConsolePage title="Billing" description="Collecting money from your customers: the processor, payments, refunds and tax." sources={sources} note="Billing is simulated. Whether the payment provider or this app collects from customers is an open question for the engine's builders, so nothing here moves real money.">
      <OwnersOnly allowed={can("set_pricing")} what="how payment is collected">
      <Panel title="Payment processor">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-hairline bg-card px-4 py-3">
          <div>
            <p className="text-[13px] font-medium">{settings.processor.connected ? settings.processor.name : "Not connected"}</p>
            <p className="text-[12px] text-muted-foreground">{settings.processor.connected ? "Card payments for plans and credit packs go through this processor." : "Connect a card processor to sell plans and credit packs."}</p>
          </div>
          <Button size="sm" variant={settings.processor.connected ? "outline" : "primary"} disabled={busy} onClick={() => save({ processor: settings.processor.connected ? { connected: false, name: null } : { connected: true, name: "Card processor (test mode)" } })}>
            {settings.processor.connected ? "Disconnect" : "Connect"}
          </Button>
        </div>
      </Panel>

      <Panel title="Tax and currency">
        <div className="divide-y divide-hairline rounded-card border border-hairline bg-card">
          <div className="flex h-11 items-center justify-between px-4 text-[13px]">
            <span>Currency</span>
            <span className="font-mono text-[12px] text-muted-foreground">{settings.currency}</span>
          </div>
          <div className="flex h-11 items-center justify-between px-4 text-[13px]">
            <span>Collect tax at checkout</span>
            <Switch checked={settings.collect_tax} disabled={busy} onCheckedChange={(collect_tax) => save({ collect_tax })} aria-label="Collect tax at checkout" />
          </div>
        </div>
      </Panel>
      </OwnersOnly>
      <Received payments={payments} refund={refund} />
    </ConsolePage>
  );
}

/** Where nothing takes card payments yet. */
export function NoBilling() {
  return (
    <ConsolePage title="Billing">
      <EmptyState icon={CreditCard} title="Payments aren’t listed here yet" body="When customers buy credits by card, the money goes to your Stripe account, and Stripe’s dashboard lists each payment. Pricing and plans says whether cards are on." />
    </ConsolePage>
  );
}
