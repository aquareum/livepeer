import { EngineError, spendStanding, type Grant } from "@livepeer/api-client";
import { FundingView } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { builderAccess, newAccounts } from "@/lib/builder-keys";
import { instance } from "@/lib/instance";
import { createGrantAction, fundGrantAction, setNewAccountsAction } from "@/lib/operator/actions";
import { operatorApi } from "@/lib/operator/client";
import { knowsSales } from "@/lib/operator/sales";

export const metadata: Metadata = { title: "Funding" };

export default async function FundingPage() {
  const client = await operatorApi();
  const { provider } = client;
  const config = await instance();
  // Only says how long the funding lasts, so the page is whole without it.
  const overview = client.getOverview().catch(() => null);
  let grants: Grant[] = [];
  let unavailable: string | null = null;
  try {
    grants = await provider.budgets.listGrants();
  } catch (error) {
    unavailable =
      error instanceof EngineError && (error.status === 401 || error.status === 403)
        ? "The engine refused to read the funding with the configured reader token. ENGINE_READER_TOKEN must be an auditor key of this instance's tenant. See System for the check."
        : "The funding couldn't be read from the engine. Check the connection on the System page.";
  }
  const spent = await overview;
  return (
    <FundingView
      grants={grants}
      standing={unavailable ? null : spendStanding(grants, { perDay: spent?.data.series.map((day) => day.wholesale_usd), lowUsd: config.payments?.lowBalanceUsd })}
      selling={knowsSales(config, provider)}
      unavailable={unavailable}
      create={createGrantAction}
      fund={fundGrantAction}
      canCreate={provider.features.create_grants}
      canFund={provider.features.fund_grants}
      newAccounts={await newAccounts()}
      setNewAccounts={setNewAccountsAction}
      // Keys are only given where the instance can open a budget on the engine.
      newAccountsLive={(await builderAccess()) !== null}
      sources={[{ name: "budgets.listGrants", source: provider.id === "mock" ? "mock" : "live" }, ...(spent ? [{ name: "getOverview", source: spent.source }] : [])]}
    />
  );
}
