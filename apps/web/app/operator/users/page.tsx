import type { Metadata } from "next";

import { ConsoleUsers } from "@/components/console";
import { signInConsole } from "@/lib/auth/people";
import { operatorApi } from "@/lib/operator/client";
import { USERS_SHOWN, userRows } from "@/lib/operator/users";

export const metadata: Metadata = { title: "Users" };

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams;
  const search = (Array.isArray(q) ? q[0] : q)?.trim().slice(0, 100) ?? "";
  const client = await operatorApi();
  const { people, unlinked, sources, from, complete } = await userRows(client, { search });
  return (
    <ConsoleUsers
      users={people}
      search={search}
      shownAtMost={USERS_SHOWN}
      names={from}
      unlinkedAccounts={complete ? unlinked.filter((account) => account.status !== "revoked").length : 0}
      signIn={from === "not_allowed" ? await signInConsole() : null}
      sources={sources}
    />
  );
}
