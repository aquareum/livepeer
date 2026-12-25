import { BrandSymbol, Button, Field, Input } from "@livepeer/ui";
import { Check } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { destination } from "@/lib/agents/clients";
import { limitText, usualLimit } from "@/lib/agents/limit";
import { readRequest, ticketFor } from "@/lib/agents/request";
import { trustedApps } from "@/lib/agents/trusted";
import { getSession, sessionSecret } from "@/lib/auth/session";
import { brandOf, instance } from "@/lib/instance";
import { moneyShown } from "@/lib/money";
import { origin } from "@/lib/origin";

// The address holds the agent's request, so no other site is told it. This one has to be: with no referrer at all
// the browser also leaves out where the form came from, which is how its answer is known to be from this page.
export const metadata: Metadata = { title: "Connect", referrer: "same-origin" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Where a person lets an agent, or someone else's app, in. It is asked every time: its name is
 * only what it says of itself, unless an owner trusts it. Then the name is the owner's, and no limit is asked for.
 */
export default async function ApprovePage({ searchParams }: Props) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(await searchParams)) if (typeof value === "string") params.set(name, value);
  const session = await getSession();
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(`/connect/approve?${params}`)}`);
  const config = await instance();
  const read = readRequest(params, await origin(), sessionSecret(), { api: config.surfaces.api });
  if ("answer" in read) redirect(read.answer);
  const symbol = <BrandSymbol brand={brandOf(config)} className="h-7 w-auto" />;
  if ("refused" in read) {
    return (
      <Frame symbol={symbol} title="This request has run out">
        <p className="mt-3 text-center text-body text-muted-foreground">Go back to your agent or app and connect {config.name} again. If that brings you back here, remove {config.name} from it and add it once more.</p>
      </Frame>
    );
  }
  const { client, redirectUri, audience } = read.request;
  const trusted = audience === "api" ? await trustedApps().at(redirectUri) : null;
  const appName = trusted?.name ?? client.name;
  const { kind, name: place } = destination(redirectUri);
  const money = moneyShown(config);
  const { ownerPays } = money;
  const may = [...(trusted ? ["See your name and email"] : []), `Make and edit video and images as you, with your ${ownerPays ? "budget" : "credits"}`, ...(config.surfaces.app ? ["See and change what’s in your library"] : [])];
  return (
    <Frame symbol={symbol} title={trusted ? `Sign in to ${appName} with your ${config.name} account` : `Connect ${appName} to ${config.name}?`}>
      <p className="mt-2 text-center text-body text-muted-foreground">Signed in as {session.email ?? session.name}</p>
      <p className="mt-6 break-words text-body font-medium">{appName} will be able to:</p>
      <ul className="mt-3 flex flex-col gap-2.5 text-body">
        {may.map((line) => (
          <li key={line} className="flex gap-2.5"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><span>{line}</span></li>
        ))}
      </ul>
      <form action="/api/oauth/approve" method="post" className="mt-6">
        <input type="hidden" name="ticket" value={ticketFor(read.request, session.userId, sessionSecret(), trusted?.id ?? null)} />
        {trusted ? null : <Field label={ownerPays ? "Most it can spend a month (USD)" : "Most it can spend a month (credits)"} hint={limitText}>
          <Input type="number" name="limit" inputMode="decimal" min={ownerPays ? "0.01" : "1"} step={ownerPays ? "0.01" : "1"} defaultValue={usualLimit(money)} className="font-mono" />
        </Field>}
        <div className="mt-6 flex gap-2">
          <Button type="submit" name="decision" value="deny" formNoValidate size="lg" className="flex-1">Cancel</Button>
          <Button type="submit" name="decision" value="approve" variant="primary" size="lg" className="flex-1">{trusted ? "Continue" : "Connect"}</Button>
        </div>
      </form>
      {/* What an owner decided about a trusted app is nothing its person has to weigh, so it is only a sign-in. */}
      {trusted ? null : (
        <p className="mt-5 text-center text-caption text-muted-foreground">
          Only connect if you just asked for this. {kind === "computer" ? "It connects a program on this computer." : <>You’ll go to <span className="break-all font-medium text-foreground">{place}</span> next.</>}
        </p>
      )}
    </Frame>
  );
}

function Frame({ symbol, title, children }: { symbol: ReactNode; title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-[420px] rounded-sheet border border-hairline bg-card p-8">
        <div className="flex justify-center">{symbol}</div>
        <h1 className="mt-6 text-balance break-words text-center text-title font-semibold tracking-[-0.01em]">{title}</h1>
        {children}
      </div>
    </main>
  );
}
