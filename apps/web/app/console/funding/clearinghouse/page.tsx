import { CLEARINGHOUSE_FEES_ETH, CLEARINGHOUSE_RESERVE_ETH, operatorCan } from "@livepeer/api-client";
import { MakeWalletView } from "@livepeer/console";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { ClearinghouseSetupPage } from "@/components/clearinghouse-setup-page";
import { ADMIN_PATHS, CLEARINGHOUSE_SETUP_PATH } from "@/lib/admin-paths";
import { onePersons } from "@/lib/auth/desktop";
import { chooseFirstLimitAction } from "@/lib/operator/actions";
import { ownClearinghouse } from "@/lib/operator/clearinghouse";
import { ethBuying } from "@/lib/operator/eth-buying";
import { requireOperator } from "@/lib/operator/client";

export const metadata: Metadata = { title: "Set up payments" };

export default async function Page() {
  const { role } = await requireOperator();
  const { open, sample, setup, address } = await ownClearinghouse();
  if (address) redirect(ADMIN_PATHS.funding);
  if (!open || !operatorCan(role, "manage_grants")) notFound();
  if (sample) return <MakeWalletView back={ADMIN_PATHS.funding} />;
  return <ClearinghouseSetupPage path={CLEARINGHOUSE_SETUP_PATH} back={ADMIN_PATHS.funding} setup={setup} byApp={onePersons()} choose={chooseFirstLimitAction} buying={ethBuying()} reserveEth={CLEARINGHOUSE_RESERVE_ETH} feesEth={CLEARINGHOUSE_FEES_ETH} />;
}
