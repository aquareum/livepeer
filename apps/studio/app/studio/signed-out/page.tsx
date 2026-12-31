import { Button } from "@livepeer/ui";
import type { Metadata } from "next";

import { Alone } from "@/components/alone";
import { OnStage } from "@/components/gateway/on-stage";
import { instance } from "@/lib/api";
import { STUDIO_BRAND } from "@/lib/brand";
import { anyGateway } from "@/lib/env";

export const metadata: Metadata = { title: "Signed out" };

const NOTICES: Readonly<Record<string, { title: string; body: string }>> = {
  ended: { title: "You’ve been signed out", body: "Sign in to carry on where you left off." },
  expired: { title: "That sign-in ran out", body: "It took too long, or began in another tab. Try again." },
  deleted: { title: "Your account is deleted", body: "Everything you made here is gone too." },
  guest: { title: "Sign in to do that", body: "Your work is saved to your account." },
  invitation: { title: "You need an invite", body: "Ask whoever runs this for an invite link." },
  unreachable: { title: "Couldn’t sign you in", body: "Studio can’t be reached right now. Try again in a moment." },
};
const LEFT = { title: "You’re signed out of Studio", body: "Everything you made is still in your library." };

export default async function SignedOutPage({ searchParams }: { searchParams: Promise<{ notice?: string | string[] }> }) {
  const { notice } = await searchParams;
  const said = (typeof notice === "string" && Object.hasOwn(NOTICES, notice) ? NOTICES[notice] : undefined) ?? LEFT;
  const any = anyGateway();
  // The page is also for when the instance can't be reached, and then it has no name at the top.
  const here = any ? null : await instance().catch(() => null);
  const brand = any ? STUDIO_BRAND : here && { name: here.name, symbol: here.logo.symbol ?? undefined, wordmark: here.logo.wordmark ?? undefined, tint: here.logo.tint };
  const house = any || (here !== null && !here.own_brand);
  return (
    <OnStage brand={brand} house={house}>
      <Alone {...said} under>
        {/* Not a <Link>: a link fetched ahead of time would begin a sign-in nobody asked for. */}
        <Button asChild variant="primary" size="lg"><a href={any ? "/studio?sign-in=%2Fstudio" : "/studio/sign-in"}>Sign in</a></Button>
      </Alone>
    </OnStage>
  );
}
