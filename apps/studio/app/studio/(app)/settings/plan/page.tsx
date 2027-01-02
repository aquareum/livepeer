import { BudgetSettings, PlanSettings, SettingsLayout } from "@livepeer/user-app";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { buyCreditPackAction, buyCreditsAction, changePlanAction, readPurchaseAction, startPurchaseAction } from "@/lib/actions";
import { balance, instance, me, owners, plan, workspace } from "@/lib/api";
import { reading } from "@/lib/page";

const ownerPays = async (): Promise<boolean> => (await instance()).payments_mode === "owner";

/** Whether they are in the company's own workspace, on a gateway that sells to everyone else. */
const companyPays = async (): Promise<boolean> => (await reading(me())).account.paid_by === "instance";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await ownerPays()) || (await companyPays()) ? "Budget" : "Plan and credits" });

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ card_payment?: string | string[] }> }) {
  if (await ownerPays()) {
    const [{ allowance }, ask] = await reading(Promise.all([balance(), owners()]));
    return <SettingsLayout current="/settings/plan"><BudgetSettings allowance={allowance} ask={ask} /></SettingsLayout>;
  }
  const { card_payment: returned } = await searchParams;
  const [account, credits, { account: current }] = await reading(Promise.all([plan(), balance(), me()]));
  // A member sees what they used, and not what is left.
  if (current.kind === "workspace" && current.role === "member") redirect("/studio/settings/usage");
  if (await companyPays()) {
    const ask = current.role === "owner" ? [] : ((await reading(workspace()))?.members ?? []).filter((member) => member.role === "owner");
    return <SettingsLayout current="/settings/plan"><BudgetSettings allowance={credits.allowance} ask={ask} company={current.name} /></SettingsLayout>;
  }
  // In a workspace only its owner buys credit or changes the plan; everyone else sees them.
  const owner = current.role === "owner" ? undefined : (await reading(workspace()))?.members.find((member) => member.role === "owner");
  return (
    <SettingsLayout current="/settings/plan">
      <PlanSettings account={account} balance={credits} buyPack={buyCreditPackAction} buyCredits={buyCreditsAction} card={{ start: startPurchaseAction, read: readPurchaseAction, returned: typeof returned === "string" ? returned : null }} changePlan={changePlanAction} readOnly={owner ? { workspace: current.name, owner: owner.name } : null} />
    </SettingsLayout>
  );
}
