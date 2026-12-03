import { DataSourceBadge, PlanSettings, SettingsLayout } from "@livepeer/user-app";
import type { Metadata } from "next";

import { buyCreditPackAction, buyCreditsAction, changePlanAction, getCreditBalanceAction } from "@/lib/actions";
import { api, currentAccount } from "@/lib/api";
import { can } from "@livepeer/api-client";
import { isDev } from "@/lib/env";

export const metadata: Metadata = { title: "Plan and credits" };

/** `checkout` is how a provider's payment page sent the person back (`lib/checkout.ts`). */
export default async function PlanPage({ searchParams }: { searchParams: Promise<{ checkout?: string | string[] }> }) {
  const { checkout: returned } = await searchParams;
  const checkout = returned === "success" || returned === "cancelled" ? returned : null;
  const client = await api();
  const [account, balance, current] = await Promise.all([client.getAccount(), client.getCreditBalance(), currentAccount()]);
  // In a workspace only its owner buys credit or changes the plan; everyone else sees them.
  const owner = current && !can(current.role, "manage_billing") ? (await client.getWorkspace()).data?.members.find((member) => member.role === "owner") : undefined;
  return (
    <SettingsLayout current="/settings/plan">
      <PlanSettings account={account.data} balance={balance.data} buyPack={buyCreditPackAction} buyCredits={buyCreditsAction} refreshBalance={getCreditBalanceAction} checkout={checkout} changePlan={changePlanAction} readOnly={current && owner ? { workspace: current.name, owner: owner.name } : null} />
      {isDev ? <DataSourceBadge sources={[{ name: "getAccount", source: account.source }, { name: "getCreditBalance", source: balance.source }]} /> : null}
    </SettingsLayout>
  );
}
