import { modeOf } from "@livepeer/config";
import { BudgetSettings, DataSourceBadge, PlanSettings, SettingsLayout } from "@livepeer/user-app";
import type { Metadata } from "next";

import { buyCreditPackAction, buyCreditsAction, changePlanAction, readPurchaseAction, startPurchaseAction } from "@/lib/actions";
import { api, currentAccount } from "@/lib/api";
import { can } from "@livepeer/api-client";
import { getSession } from "@/lib/auth/session";
import { isDev } from "@/lib/env";
import { instance } from "@/lib/instance";
import { operators } from "@/lib/operators";

export const generateMetadata = async (): Promise<Metadata> => ({ title: modeOf(await instance()) === "owner" ? "Budget" : "Plan and credits" });

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ card_payment?: string | string[] }> }) {
  const client = await api();
  if (modeOf(await instance()) === "owner") {
    const [budget, session] = await Promise.all([client.getCreditBalance(), getSession()]);
    // Whoever runs the instance sets budgets, so they are the ones to ask, and someone who does needn't.
    const ask = session?.role === "operator" ? [] : (await operators().operators()).filter((operator) => operator.role === "owner").map(({ name, email }) => ({ name, email }));
    return (
      <SettingsLayout current="/settings/plan">
        <BudgetSettings allowance={budget.data.allowance} ask={ask} />
        {isDev ? <DataSourceBadge sources={[{ name: "getCreditBalance", source: budget.source }]} /> : null}
      </SettingsLayout>
    );
  }
  const { card_payment: returned } = await searchParams;
  const [account, balance, current] = await Promise.all([client.getAccount(), client.getCreditBalance(), currentAccount()]);
  // In a workspace only its owner buys credit or changes the plan; everyone else sees them.
  const owner = current && !can(current.role, "manage_billing") ? (await client.getWorkspace()).data?.members.find((member) => member.role === "owner") : undefined;
  return (
    <SettingsLayout current="/settings/plan">
      <PlanSettings account={account.data} balance={balance.data} buyPack={buyCreditPackAction} buyCredits={buyCreditsAction} card={{ start: startPurchaseAction, read: readPurchaseAction, returned: typeof returned === "string" ? returned : null }} changePlan={changePlanAction} readOnly={current && owner ? { workspace: current.name, owner: owner.name } : null} />
      {isDev ? <DataSourceBadge sources={[{ name: "getAccount", source: account.source }, { name: "getCreditBalance", source: balance.source }]} /> : null}
    </SettingsLayout>
  );
}
