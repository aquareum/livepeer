import type { Metadata } from "next";

import { ConsoleUsers } from "@/components/console";
import { signInConsole } from "@/lib/auth/people";
import { instance } from "@/lib/instance";
import { operatorApi } from "@/lib/operator/client";
import { personInvitationRows } from "@/lib/operator/invitations";
import { USERS_SHOWN, userRows } from "@/lib/operator/users";

export const metadata: Metadata = { title: "Users" };

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams;
  const search = (Array.isArray(q) ? q[0] : q)?.trim().slice(0, 100) ?? "";
  const client = await operatorApi();
  const [{ people, unlinked, sources, from, complete }, invitations, config] = await Promise.all([userRows(client, { search }), personInvitationRows(client), instance()]);
  return (
    <ConsoleUsers
      users={people}
      search={search}
      shownAtMost={USERS_SHOWN}
      names={from}
      unlinkedAccounts={complete ? unlinked.filter((account) => account.status !== "revoked").length : 0}
      signIn={from === "not_allowed" ? await signInConsole() : null}
      sources={sources}
      invitations={{ invitations, signUp: config.auth?.signUp ?? "open", origin: config.domain ? `https://${config.domain}` : "" }}
    />
  );
}
