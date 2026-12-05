import { KeysView } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { ConsoleLink } from "@/components/console";
import { issueKeyAction, revokeKeyAction, revokePersonApiKeyAction } from "@/lib/operator/actions";
import { operatorApi } from "@/lib/operator/client";
import { namesOf } from "@/lib/operator/users";

export const metadata: Metadata = { title: "Keys" };

export default async function KeysPage() {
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
      Link={ConsoleLink}
      sources={[
        { name: "listAccessKeys", source: keys.source },
        { name: "listPeopleApiKeys", source: peopleKeys.source },
      ]}
    />
  );
}
