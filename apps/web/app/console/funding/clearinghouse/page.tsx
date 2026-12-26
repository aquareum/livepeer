import { CLEARINGHOUSE_FEES_ETH, CLEARINGHOUSE_RESERVE_ETH, operatorCan } from "@livepeer/api-client";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { ClearinghouseSetupPage } from "@/components/clearinghouse-setup-page";
import { ADMIN_PATHS, CLEARINGHOUSE_SETUP_PATH } from "@/lib/admin-paths";
import { instance } from "@/lib/instance";
import { ownClearinghouse } from "@/lib/operator/clearinghouse";
import { requireOperator } from "@/lib/operator/client";

export const metadata: Metadata = { title: "Set up your clearinghouse" };

export default async function Page() {
  const { role } = await requireOperator();
  const config = await instance();
  const { open, setup, address } = await ownClearinghouse(config);
  if (address) redirect(ADMIN_PATHS.funding);
  if (!open || !operatorCan(role, "manage_grants")) notFound();
  return <ClearinghouseSetupPage path={CLEARINGHOUSE_SETUP_PATH} back={ADMIN_PATHS.funding} setup={setup} testSignIn={!setup && config.auth?.provider !== "oidc"} reserveEth={CLEARINGHOUSE_RESERVE_ETH} feesEth={CLEARINGHOUSE_FEES_ETH} />;
}
