import { EngineError, spendStanding, type Grant } from "@livepeer/api-client";
import { FundingView } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { builderAccess, newAccounts } from "@/lib/builder-keys";
import { instance } from "@/lib/instance";
import { createGrantAction, fundGrantAction, setNewAccountsAction } from "@/lib/operator/actions";
import { operatorApi } from "@/lib/operator/client";

export const metadata: Metadata = { title: "Funding" };

export default async function FundingPage() {
  const { provider } = await operatorApi();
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
  return (
    <FundingView
      grants={grants}
      standing={unavailable ? null : spendStanding(grants, (await instance()).payments?.lowBalanceUsd)}
      unavailable={unavailable}
      create={createGrantAction}
      fund={fundGrantAction}
      canCreate={provider.features.create_grants}
      canFund={provider.features.fund_grants}
      newAccounts={await newAccounts()}
      setNewAccounts={setNewAccountsAction}
      // Keys are only given where the instance can open a budget on the engine.
      newAccountsLive={(await builderAccess()) !== null}
      sources={[{ name: "budgets.listGrants", source: provider.id === "mock" ? "mock" : "live" }]}
    />
  );
}
