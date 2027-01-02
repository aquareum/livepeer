import { DevelopersLayout, exampleCall, keyModels, playable } from "@livepeer/user-app";
import { KeyRound } from "lucide-react";
import type { Metadata } from "next";

import { Api } from "@/components/api";
import { OlderGateway } from "@/components/older-gateway";
import { addresses } from "@/lib/addresses";
import { apiKeys, catalogue, instance, offerings } from "@/lib/api";
import { person, reading } from "@/lib/page";
import { errandIn, signInOnHomeHref } from "@/lib/paths";

export const metadata: Metadata = { title: "API" };

const NOTICES: Readonly<Record<string, string>> = {
  failed: "That wasn’t confirmed, so no key was made. Try again when you’re ready.",
  "someone-else": "You confirmed with a different account from the one you’re using here, so no key was made. Try again with this one.",
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ApiPage({ searchParams }: Props) {
  const [{ surfaces }, { key, notice }, { instance: origin }, who] = await Promise.all([instance(), searchParams, addresses(), person()]);
  // Their own workspace is theirs alone, and needs no name here.
  const workspace = who?.account.kind === "workspace" && who.account.id !== who.id ? who.account : null;
  const keptBy = workspace?.role === "member" ? workspace.name : null;
  const [own, offered, [first]] = await reading(Promise.all([who && keptBy === null ? apiKeys() : null, offerings(), catalogue().then((found) => playable(found ?? []))]));
  const said = typeof notice === "string" ? NOTICES[notice] : undefined;
  return (
    <DevelopersLayout current="" surfaces={surfaces}>
      {said ? <p role="status" className="mb-6 rounded-md border border-hairline px-4 py-3 text-caption text-subtle-foreground">{said}</p> : null}
      {who && keptBy === null && own === null ? (
        <OlderGateway icon={KeyRound} title="Keys are made on the gateway’s own page" href={`${origin}/developers`} />
      ) : (
        <Api
          own={own ?? (keptBy === null ? null : { keys: [], rules: { max_days: null, limit_credits: null, models: null }, confirmed_until: null })}
          models={keyModels(offered)}
          workspace={workspace?.name ?? null}
          keptBy={keptBy}
          resume={own?.confirmed_until ? errandIn(key) : null}
          signInHref={signInOnHomeHref("/studio/api")}
          surfaces={surfaces}
          use={{ origin, ...exampleCall(first) }}
        />
      )}
    </DevelopersLayout>
  );
}
