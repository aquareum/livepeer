import { PricingView } from "@livepeer/console";
import type { Metadata } from "next";

import { ConsoleLink } from "@/components/console";
import { instance } from "@/lib/instance";
import { saveCreditPackAction, savePlanAction, saveTopUpRangeAction } from "@/lib/operator/actions";
import { operatorApi, pricing } from "@/lib/operator/client";
import { cardSales } from "@/lib/sales";

export const metadata: Metadata = { title: "Pricing and plans" };

export default async function PricingPage() {
  const { provider } = await operatorApi();
  const [plans, packs, topUp] = await Promise.all([provider.plans.listPlans(), provider.plans.listCreditPacks(), provider.plans.getTopUpRange()]);
  const [rule, sales] = [await pricing(), cardSales(await instance())];
  const byCard = rule.keptBack || sales ? { limits: (await sales?.limits().catch(() => null)) ?? null, set: sales !== null } : null;
  const source = provider.id === "mock" ? "mock" : "live";
  return (
    <PricingView
      provider={{ name: provider.name, features: provider.features }}
      plans={plans}
      packs={packs}
      topUp={topUp}
      markup={rule}
      byCard={byCard}
      savePlan={savePlanAction}
      savePack={saveCreditPackAction}
      saveTopUp={saveTopUpRangeAction}
      Link={ConsoleLink}
      sources={[{ name: "plans.listPlans", source }, { name: "plans.listCreditPacks", source }, { name: "plans.getTopUpRange", source }]}
    />
  );
}
