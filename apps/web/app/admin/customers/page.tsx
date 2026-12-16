import { modeOf } from "@livepeer/config";
import { CustomersView } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { ConsoleLink, ConsoleUsers } from "@/components/console";
import { signInConsole } from "@/lib/auth/people";
import { instance } from "@/lib/instance";
import { createCustomerAction } from "@/lib/operator/actions";
import { operatorApi } from "@/lib/operator/client";
import { personInvitationRows } from "@/lib/operator/invitations";
import { customerRow } from "@/lib/operator/user-rows";
import { USERS_SHOWN, userRows } from "@/lib/operator/users";
import { operators } from "@/lib/operators";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const client = await operatorApi();
  const config = await instance();
  const { provider } = client;
  const selling = modeOf(config) === "merchant";
  const made = provider.features.customers ? await provider.customers.list() : [];
  // Nobody signs up here, so the only customers are those a backend made. The people who sign in are on Team.
  if (!selling || !config.surfaces.app) {
    return <CustomersView customers={made} supported={provider.features.customers} selling={selling} create={createCustomerAction} Link={ConsoleLink} sources={[{ name: "customers.list", source: "mock" }]} />;
  }
  const { q } = await searchParams;
  const search = (Array.isArray(q) ? q[0] : q)?.trim().slice(0, 100) ?? "";
  const [{ people, unlinked, sources, from, complete }, invitations, team] = await Promise.all([userRows(client, { search }), personInvitationRows(client), operators().operators()]);
  // Those who run the instance sign in here too, and it doesn't sell to them.
  const customers = people.filter((person) => !team.some((operator) => operator.user_id === person.id));
  const needle = search.toLowerCase();
  const found = made.filter((customer) => !needle || [customer.id, customer.external_id, customer.name, customer.email].some((value) => value?.toLowerCase().includes(needle)));
  return (
    <ConsoleUsers
      users={[...customers, ...found.map(customerRow)]}
      search={search}
      shownAtMost={USERS_SHOWN}
      names={from}
      unlinkedAccounts={complete ? unlinked.filter((account) => account.status !== "revoked").length : 0}
      signIn={from === "not_allowed" ? await signInConsole() : null}
      sources={[...sources, ...(provider.features.customers ? [{ name: "customers.list", source: "mock" as const }] : [])]}
      invitations={{ invitations, signUp: config.auth?.signUp ?? "open", origin: config.domain ? `https://${config.domain}` : "" }}
    />
  );
}
