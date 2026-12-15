import { ConsoleBody, KeysView, ScopeFilter, scopeFrom } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { OwnKeys } from "@/components/api-view";
import { ConsoleLink } from "@/components/console";
import { issueKeyAction, revokeKeyAction, revokePersonApiKeyAction } from "@/lib/operator/actions";
import { operatorApi } from "@/lib/operator/client";
import { adminViewer, scopeFor } from "@/lib/operator/standing";
import { namesOf } from "@/lib/operator/users";

export const metadata: Metadata = { title: "Keys" };

export default async function KeysPage({ searchParams }: { searchParams: Promise<{ whose?: string | string[] }> }) {
  const { role } = await adminViewer();
  // A key is made here as well as looked after, so this page opens on one's own.
  const scope = scopeFor(scopeFrom((await searchParams).whose) ?? "mine", role);
  const filter = role ? <ScopeFilter scope={scope} href="/admin/api/keys" Link={ConsoleLink} /> : null;
  if (scope === "mine") {
    return (
      <ConsoleBody>
        {filter ? <div className="mb-4">{filter}</div> : null}
        <OwnKeys />
      </ConsoleBody>
    );
  }
  const client = await operatorApi();
  const [keys, peopleKeys] = await Promise.all([client.listAccessKeys(), client.listPeopleApiKeys()]);
  const names = await namesOf(client, peopleKeys.data.map((key) => key.user_id));
  return (
    <KeysView
      keys={keys.data}
      issue={issueKeyAction}
      revoke={revokeKeyAction}
      peopleKeys={peopleKeys.data.map((key) => ({ ...key, person: names.get(key.user_id) ?? null }))}
      revokePersonKey={revokePersonApiKeyAction}
      filter={filter}
      Link={ConsoleLink}
      sources={[
        { name: "listAccessKeys", source: keys.source },
        { name: "listPeopleApiKeys", source: peopleKeys.source },
      ]}
    />
  );
}
