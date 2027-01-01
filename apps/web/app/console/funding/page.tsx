import { EngineError, creditCover, operatorCan, spendStanding, type Grant } from "@livepeer/api-client";
import { FundingView } from "@livepeer/console";
import type { Metadata } from "next";

import { CLEARINGHOUSE_SETUP_PATH } from "@/lib/admin-paths";
import { onePersons } from "@/lib/auth/desktop";
import { builderAccess, newAccounts } from "@/lib/builder-keys";
import { instance } from "@/lib/instance";
import { chooseTopUpAction, createGrantAction, fundGrantAction, readClearinghouseFundsAction, readTakingBackAction, readCardPaymentAction, readTopUpAction, setNewAccountsAction, startCardPaymentAction, startPaymentsAction, takeEthBackAction } from "@/lib/operator/actions";
import { cardLimits, paysByCard } from "@/lib/operator/cards";
import { operatorApi, requireOperator } from "@/lib/operator/client";
import { backed, canAddEth, canTakeBack, countArrival, knowsWallet, ownClearinghouse, payingWallet } from "@/lib/operator/clearinghouse";
import { ethBuying } from "@/lib/operator/eth-buying";
import { knowsSales } from "@/lib/operator/sales";
import { cardSales } from "@/lib/sales";

export const metadata: Metadata = { title: "Funding" };

export default async function FundingPage({ searchParams }: { searchParams: Promise<{ clearinghouse?: string; card_payment?: string | string[] }> }) {
  const [client, { role }] = await Promise.all([operatorApi(), requireOperator()]);
  const { provider } = client;
  const config = await instance();
  // Only says how long the funding lasts, so the page is whole without it.
  const overview = client.getOverview().catch(() => null);
  // Before the funds, since jobs may spend ETH that has just arrived. The page is whole without it, and it is tried again.
  if (operatorCan(role, "manage_grants")) await countArrival();
  const wallet = await payingWallet();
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
  const [spent, own, { clearinghouse, card_payment: returned }, limits] = await Promise.all([overview, ownClearinghouse(), searchParams, paysByCard() ? cardLimits() : null]);
  const standing = unavailable ? null : backed(spendStanding(grants, { perDay: spent?.data.series.map((day) => day.wholesale_usd), lowUsd: config.payments?.lowBalanceUsd, walletUsd: wallet?.usd }), own);
  return (
    <FundingView
      grants={grants}
      standing={standing}
      selling={knowsSales(config, provider)}
      cover={standing && cardSales(config) ? creditCover(grants, standing.left_usd) : null}
      unavailable={unavailable}
      create={createGrantAction}
      fund={fundGrantAction}
      canCreate={provider.features.create_grants}
      canFund={provider.features.fund_grants}
      newAccounts={await newAccounts()}
      setNewAccounts={onePersons() ? null : setNewAccountsAction}
      // Keys are only given where the instance can open a budget on the engine.
      newAccountsLive={(await builderAccess()) !== null}
      clearinghouse={{ setUp: own.open ? { href: CLEARINGHOUSE_SETUP_PATH, begun: own.setup !== null, unpaid: own.unpaid, sample: own.sample } : null, address: operatorCan(role, "manage_grants") ? own.address : null, takingBack: own.taking_back, readFunds: readClearinghouseFundsAction, back: (await canTakeBack()) ? { take: takeEthBackAction, start: startPaymentsAction, read: readTakingBackAction } : null }}
      wallet={knowsWallet() ? { has: wallet, canAdd: canAddEth(), buying: ethBuying(), choose: chooseTopUpAction, read: readTopUpAction } : null}
      card={paysByCard() ? { limits, start: startCardPaymentAction, read: readCardPaymentAction, returned: typeof returned === "string" ? returned : null } : null}
      justConnected={clearinghouse === "connected" && own.address !== null}
      sources={[{ name: "budgets.listGrants", source: provider.id === "mock" ? "mock" : "live" }, ...(paysByCard() ? [{ name: "cards", source: provider.id === "mock" ? "mock" as const : "live" as const }] : []), ...(spent ? [{ name: "getOverview", source: spent.source }] : [])]}
    />
  );
}
