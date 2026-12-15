"use client";

import type { CreditBalance } from "@livepeer/api-client";
import { Card, EmptyState, RollingNumber } from "@livepeer/ui";
import { Wallet } from "lucide-react";

import { useCredits } from "../shell/credits";
import { useMoney } from "../shell/money";

const usd = (amount: string | number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(amount));

/**
 * A person's budget on an instance whose owner pays: what they were given, what they have used, and who to
 * ask for more. There is no plan and nothing to buy.
 */
export function BudgetSettings({ allowance, ask }: {
  allowance: CreditBalance["allowance"];
  /** The people who can give them more; empty when that is the reader. */
  ask: ReadonlyArray<{ name: string; email: string | null }>;
}) {
  const { credits } = useCredits();
  const { figure } = useMoney();
  const granted = Number(allowance.granted);
  if (granted <= 0) {
    return <EmptyState icon={Wallet} title="No budget yet" body={ask.length > 0 ? `Nothing can run until you have one. Ask ${names(ask)}.` : "Nothing can run until you have one. Give yourself one in the admin, under Settings, Team."} />;
  }
  const share = Math.min(1, Number(allowance.spent) / granted);
  return (
    <Card className="p-5">
      <p className="text-caption font-medium text-subtle-foreground">Left to spend</p>
      <p className="mt-1 text-display font-semibold tracking-[-0.02em]"><RollingNumber value={credits} format={figure} /></p>
      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-secondary" role="meter" aria-label="Budget used" aria-valuemin={0} aria-valuemax={granted} aria-valuenow={Number(allowance.spent)}>
        <div className="h-full rounded-full bg-foreground/70" style={{ width: `${share * 100}%` }} />
      </div>
      <p className="mt-2 font-mono text-[11px] text-subtle-foreground">{usd(allowance.spent)} of {usd(granted)} used</p>
      <p className="mt-5 max-w-[56ch] text-caption text-muted-foreground">
        Each job costs what the network charges for it.{" "}
        {ask.length > 0 ? `For more, ask ${names(ask)}.` : "You run this instance: add to a budget in the admin, under Settings, Team."}
      </p>
    </Card>
  );
}

const names = (people: ReadonlyArray<{ name: string; email: string | null }>): string =>
  new Intl.ListFormat("en", { type: "disjunction" }).format(people.map((person) => (person.email ? `${person.name} (${person.email})` : person.name)));
