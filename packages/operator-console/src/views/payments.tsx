"use client";

import type { BillingSettings, DataSource } from "@livepeer/api-client";
import { Button, Switch } from "@livepeer/ui";
import { useState } from "react";

import { ConsolePage, Panel } from "../components/parts";
import { OwnersOnly, useOperatorCan } from "../shell/role";

export interface PaymentsViewProps {
  settings: BillingSettings;
  update: (patch: Partial<BillingSettings>) => Promise<BillingSettings>;
  sources: ReadonlyArray<{ name: string; source: DataSource }>;
}

/** How the instance takes its customers' money. What came in is on Finance. */
export function PaymentsView({ settings: initial, update, sources }: PaymentsViewProps) {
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
    <ConsolePage title="Payments" description="How you accept your customers' money: the card processor, currency and tax." sources={sources} note="Payments are simulated. Whether the payment provider or this app collects from customers is an open question for the engine's builders, so nothing here moves real money.">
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
    </ConsolePage>
  );
}
