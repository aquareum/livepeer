import { BudgetSettings, PlanSettings, SettingsLayout } from "@livepeer/user-app";
import type { Metadata } from "next";

import { buyCreditPackAction, buyCreditsAction, changePlanAction } from "@/lib/actions";
import { balance, instance, me, owners, plan, workspace } from "@/lib/api";
import { reading } from "@/lib/page";

const ownerPays = async (): Promise<boolean> => (await instance()).payments_mode === "owner";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await ownerPays()) ? "Budget" : "Plan and credits" });

export default async function PlanPage() {
  if (await ownerPays()) {
    const [{ allowance }, ask] = await reading(Promise.all([balance(), owners()]));
    return <SettingsLayout current="/settings/plan"><BudgetSettings allowance={allowance} ask={ask} /></SettingsLayout>;
  }
  const [account, credits, { account: current }] = await reading(Promise.all([plan(), balance(), me()]));
  // In a workspace only its owner buys credit or changes the plan; everyone else sees them.
  const owner = current.role === "owner" ? undefined : (await reading(workspace()))?.members.find((member) => member.role === "owner");
  return (
    <SettingsLayout current="/settings/plan">
      <PlanSettings account={account} balance={credits} buyPack={buyCreditPackAction} buyCredits={buyCreditsAction} changePlan={changePlanAction} readOnly={owner ? { workspace: current.name, owner: owner.name } : null} />
    </SettingsLayout>
  );
}
