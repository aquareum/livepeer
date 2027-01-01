import { Button, EmptyState, Page } from "@livepeer/ui";
import { DevelopersLayout, describeService, exampleCall, keyModels } from "@livepeer/user-app";
import { KeyRound } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Api } from "@/components/api";
import { addresses } from "@/lib/addresses";
import { apiKeys, instance, mediums, offerings } from "@/lib/api";
import { person, reading } from "@/lib/page";
import { errandIn, signInOnHomeHref } from "@/lib/paths";

export const metadata: Metadata = { title: "API" };

const NOTICES: Readonly<Record<string, string>> = {
  failed: "That wasn’t confirmed, so no key was made. Try again when you’re ready.",
  "someone-else": "You confirmed with a different account from the one you’re using here, so no key was made. Try again with this one.",
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ApiPage({ searchParams }: Props) {
  const { surfaces, console_for_everyone: inConsole = false } = await instance();
  if (!surfaces.api && !surfaces.mcp) notFound();
  const [{ key, notice }, { instance: origin, app }, who] = await Promise.all([searchParams, addresses(), person()]);
  const workspace = who?.account.kind === "workspace" ? who.account : null;
  const keptBy = workspace?.role === "member" ? workspace.name : null;
  const [own, offered, studio] = await reading(Promise.all([who && keptBy === null ? apiKeys() : null, offerings(), mediums()]));
  const said = typeof notice === "string" ? NOTICES[notice] : undefined;
  const content = (
    <>
      {said ? <p role="status" className="mb-6 rounded-md border border-hairline px-4 py-3 text-caption text-subtle-foreground">{said}</p> : null}
      {who && keptBy === null && own === null ? (
        // An instance from before Studio could have them.
        <EmptyState icon={KeyRound} title="Keys are made on the gateway’s own page" body="This gateway is an older version, which doesn’t let Studio make keys yet." action={<Button asChild variant="primary"><a href={`${origin}/developers`}>Open its API page</a></Button>} />
      ) : (
        <Api
          own={own ?? (keptBy === null ? null : { keys: [], rules: { max_days: null, limit_credits: null, models: null }, confirmed_until: null })}
          models={keyModels(offered)}
          workspace={workspace?.name ?? null}
          keptBy={keptBy}
          resume={own?.confirmed_until ? errandIn(key) : null}
          signInHref={signInOnHomeHref("/studio/api")}
          surfaces={surfaces}
          use={{ origin, ...exampleCall(studio) }}
        />
      )}
    </>
  );
  // At the gateway's own address its other API pages are the next tab. Where they would open a browser, or the console, this page stands alone.
  return app === origin && !inConsole ? (
    <DevelopersLayout current="" surfaces={surfaces}>{content}</DevelopersLayout>
  ) : (
    <Page title="API" description={describeService(surfaces)} width="wide">{content}</Page>
  );
}
