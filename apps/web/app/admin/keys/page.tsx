import { ConsolePage, KeysView, ScopeFilter, scopeFrom } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { OwnKeys } from "@/components/api-view";
import { ConsoleLink } from "@/components/console";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { instance } from "@/lib/instance";
import { issueKeyAction, revokeKeyAction, revokePersonApiKeyAction } from "@/lib/operator/actions";
import { operatorApi } from "@/lib/operator/client";
import { adminViewer, scopeFor } from "@/lib/operator/standing";
import { namesOf } from "@/lib/operator/users";
import { developerConsole } from "@/lib/surfaces";

export const metadata: Metadata = { title: "Keys" };

export default async function KeysPage({ searchParams }: { searchParams: Promise<{ whose?: string | string[] }> }) {
  const { role } = await adminViewer();
  // A key is made here as well as looked after, so this page opens on one's own. With nothing to call, nobody has one.
  const callable = developerConsole((await instance()).surfaces);
  const scope = callable ? scopeFor(scopeFrom((await searchParams).whose) ?? "mine", role) : "everyone";
  const filter = role && callable ? <ScopeFilter scope={scope} href={ADMIN_PATHS.keys} Link={ConsoleLink} /> : null;
  if (scope === "mine") {
    return (
      <ConsolePage title="Keys" description="Your keys for calling this instance." actions={filter}>
        <OwnKeys />
      </ConsolePage>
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
