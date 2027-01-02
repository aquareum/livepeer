import { BrandSymbol, Button } from "@livepeer/ui";
import { AgentWorkspaceFields } from "@livepeer/user-app";
import { Check } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { destination } from "@/lib/agents/clients";
import { confirmFirst, confirmationCode, mayConfirmAt } from "@/lib/agents/confirmation";
import { isDesktopStudio } from "@/lib/agents/desktop-studio";
import { usualLimit } from "@/lib/agents/limit";
import { methodPressed } from "@/lib/agents/sign-in-params";
import { answerTo, readRequest, ticketFor } from "@/lib/agents/request";
import { straightIn } from "@/lib/agents/straight-in";
import { KEY_MINUTES } from "@/lib/auth/fresh";
import { signInMethods } from "@/lib/auth/methods";
import { getSession, sessionSecret } from "@/lib/auth/session";
import { ALLOW_STUDIO_PATH, hostedStudio, mayAllowStudio } from "@/lib/hosted-studio";
import { brandOf, instance } from "@/lib/instance";
import { accounts } from "@/lib/api";
import { moneyIn, moneyShown } from "@/lib/money";
import { origin } from "@/lib/origin";

// The address holds the agent's request, so no other site is told it. This one has to be: with no referrer at all
// the browser also leaves out where the form came from, which is how its answer is known to be from this page.
export const metadata: Metadata = { title: "Connect", referrer: "same-origin" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Where a person lets an agent in. It is asked every time: its name is only what it says of itself. Livepeer Studio on a
 * computer, which no owner lists, is asked about every time too, since any program there could pretend to be it. An app the owner runs is part of
 * the instance to its people, so signing in to one shows nothing here. No other app can sign people in.
 */
export default async function ApprovePage({ searchParams }: Props) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(await searchParams)) if (typeof value === "string") params.set(name, value);
  const session = await getSession();
  if (!session) {
    // An app may have asked how already. What it says is only a shortcut to a method this instance offers.
    const method = methodPressed(params, await signInMethods());
    params.delete("login_method");
    const next = encodeURIComponent(`/connect/approve?${params}`);
    redirect(method ? `/auth/start?method=${method}&next=${next}` : `/sign-in?next=${next}`);
  }
  const config = await instance();
  const at = await origin();
  const read = readRequest(params, at, sessionSecret(), { mcp: config.surfaces.mcp, api: config.surfaces.api || config.surfaces.app });
  if ("answer" in read) redirect(read.answer);
  const symbol = <BrandSymbol brand={brandOf(config)} className="h-6 w-auto" />;
  if ("refused" in read) {
    return (
      <Frame symbol={symbol} title="This request has run out">
        <p className="mt-3 text-center text-body text-muted-foreground">Go back to your agent or app and connect {config.name} again. If that brings you back here, remove {config.name} from it and add it once more.</p>
      </Frame>
    );
  }
  if (read.request.confirming) {
    const { request } = read;
    if (!mayConfirmAt(request.redirectUri, at) || !config.surfaces.app) redirect("/");
    const first = confirmFirst(params, session);
    if (first === "refused") redirect(answerTo(request, at, { error: "login_required" }));
    if (first) redirect(first);
    // The instance's own pages asked. On a computer any program could have, so there its person is asked as well.
    if (!isDesktopStudio(request.redirectUri)) redirect(answerTo(request, at, { code: confirmationCode(request, session, sessionSecret()) }));
    return (
      <Frame symbol={symbol} title="Let Livepeer Studio make API keys?">
        <p className="mt-2 text-balance text-center text-body text-muted-foreground">For the next {KEY_MINUTES} minutes, the app on this computer can make keys for your account, {session.email ?? session.name}.</p>
        <Decision ticket={ticketFor(request, session.userId, sessionSecret())} />
        <p className="mt-5 text-balance text-center text-caption text-muted-foreground">Only continue if you just asked for a key in the Livepeer Studio app.</p>
      </Frame>
    );
  }
  if (read.request.audience === "api") {
    if (isDesktopStudio(read.request.redirectUri) && config.surfaces.app) {
      return (
        <Frame symbol={symbol} title="Sign in to Livepeer Studio?">
          <p className="mt-2 text-balance text-center text-body text-muted-foreground">The app on this computer will use your account, {session.email ?? session.name}.</p>
          <Decision ticket={ticketFor(read.request, session.userId, sessionSecret())} />
          <p className="mt-5 text-balance text-center text-caption text-muted-foreground">Only continue if you just pressed sign in, in the Livepeer Studio app.</p>
        </Frame>
      );
    }
    const code = await straightIn(read.request, session, at);
    if (code) redirect(answerTo(read.request, at, { code }));
    // The Studio anyone can use is let in with one press by whoever runs this instance. Anyone else goes back to it to read that it isn't yet.
    if (read.request.redirectUri === hostedStudio()?.redirectUri) redirect((await mayAllowStudio(session)) === "no" ? answerTo(read.request, at, { error: "not_allowed" }) : ALLOW_STUDIO_PATH);
    return (
      <Frame symbol={symbol} title="This app can’t sign you in yet">
        <p className="mt-3 text-center text-body text-muted-foreground">If you run {config.name}, add the app under Your apps on the console’s API page, with this return address:</p>
        <p className="mt-3 break-all text-center font-mono text-caption">{read.request.redirectUri}</p>
      </Frame>
    );
  }
  const { client, redirectUri } = read.request;
  const { kind, name: place } = destination(redirectUri);
  const money = moneyShown(config);
  const { ownerPays } = money;
  const list = await accounts();
  const places = (list?.accounts ?? []).filter(({ status }) => status === "active").map(({ id, name, paid_by }) => {
    const there = moneyIn(paid_by, money);
    return { id, name, month: String(usualLimit(there)), ownerPays: there.ownerPays };
  });
  const may = [`Make and edit video and images as you, with your ${ownerPays ? "budget" : "credits"}`, ...(config.surfaces.app ? ["See and change what’s in your library"] : [])];
  return (
    <Frame symbol={symbol} title={`Connect ${client.name} to ${config.name}?`}>
      <p className="mt-2 text-center text-body text-muted-foreground">Signed in as {session.email ?? session.name}</p>
      <p className="mt-6 break-words text-body font-medium">{client.name} will be able to:</p>
      <ul className="mt-3 flex flex-col gap-2.5 text-body">
        {may.map((line) => (
          <li key={line} className="flex gap-2.5"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><span>{line}</span></li>
        ))}
      </ul>
      <form action="/api/oauth/approve" method="post" className="mt-6">
        <input type="hidden" name="ticket" value={ticketFor(read.request, session.userId, sessionSecret())} />
        <AgentWorkspaceFields workspaces={places} current={list?.current ?? ""} creditsPerUsd={money.creditsPerUsd} />
        <div className="mt-6 flex gap-2">
          <Button type="submit" name="decision" value="deny" formNoValidate size="lg" className="flex-1">Cancel</Button>
          <Button type="submit" name="decision" value="approve" variant="primary" size="lg" className="flex-1">Connect</Button>
        </div>
      </form>
      <p className="mt-5 text-center text-caption text-muted-foreground">
        Only connect if you just asked for this. {kind === "computer" ? "It connects a program on this computer." : <>You’ll go to <span className="break-all font-medium text-foreground">{place}</span> next.</>}
      </p>
    </Frame>
  );
}

/** Yes or no to the app on someone's computer. */
function Decision({ ticket }: { ticket: string }) {
  return (
    <form action="/api/oauth/approve" method="post" className="mt-7 flex gap-2">
      <input type="hidden" name="ticket" value={ticket} />
      <Button type="submit" name="decision" value="deny" size="lg" className="flex-1">Cancel</Button>
      <Button type="submit" name="decision" value="approve" variant="primary" size="lg" className="flex-1">Continue</Button>
    </form>
  );
}

function Frame({ symbol, title, children }: { symbol: ReactNode; title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-[420px] rounded-sheet border border-hairline bg-card p-8">
        <div className="flex justify-center">{symbol}</div>
        <h1 className="mt-6 page-title text-balance break-words text-center">{title}</h1>
        {children}
      </div>
    </main>
  );
}
