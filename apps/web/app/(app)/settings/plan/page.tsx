import { DataSourceBadge, PaymentMethodsSettings, PlanSettings, SettingsLayout } from "@livepeer/user-app";
import type { Metadata } from "next";

import {
  addPaymentMethodAction,
  buyCreditPackAction,
  buyCreditsAction,
  changePlanAction,
  getCreditBalanceAction,
  removePaymentMethodAction,
  setDefaultPaymentMethodAction,
} from "@/lib/actions";
import { api, currentAccount } from "@/lib/api";
import { can } from "@livepeer/api-client";
import { isDev } from "@/lib/env";

export const metadata: Metadata = { title: "Plan and credits" };

/** How a provider's hosted page sent the person back (`lib/checkout.ts`): `success`, `cancelled`, or nothing. */
const returned = (value: string | string[] | undefined) => (value === "success" || value === "cancelled" ? value : null);

/** `checkout` follows a purchase, `card` the adding of a card. */
export default async function PlanPage({ searchParams }: { searchParams: Promise<{ checkout?: string | string[]; card?: string | string[] }> }) {
  const query = await searchParams;
  const client = await api();
  const [account, balance, current] = await Promise.all([client.getAccount(), client.getCreditBalance(), currentAccount()]);
  // In a workspace only its owner buys credit or changes the plan; everyone else sees them.
  const owner = current && !can(current.role, "manage_billing") ? (await client.getWorkspace()).data?.members.find((member) => member.role === "owner") : undefined;
  const manages = !(current && owner);
  // Cards, where the provider keeps them, for whoever manages the account's billing.
  // A provider that can't be reached leaves the section out rather than the page.
  const methods = manages && account.data.provider.features.payment_methods ? await client.listPaymentMethods().then((answer) => answer.data, () => null) : null;
  return (
    <SettingsLayout current="/settings/plan">
      <PlanSettings account={account.data} balance={balance.data} buyPack={buyCreditPackAction} buyCredits={buyCreditsAction} refreshBalance={getCreditBalanceAction} checkout={returned(query.checkout)} changePlan={changePlanAction} readOnly={current && owner ? { workspace: current.name, owner: owner.name } : null} />
      {methods ? <PaymentMethodsSettings methods={methods} add={addPaymentMethodAction} setDefault={setDefaultPaymentMethodAction} remove={removePaymentMethodAction} card={returned(query.card)} /> : null}
      {isDev ? <DataSourceBadge sources={[{ name: "getAccount", source: account.source }, { name: "getCreditBalance", source: balance.source }]} /> : null}
    </SettingsLayout>
  );
}
