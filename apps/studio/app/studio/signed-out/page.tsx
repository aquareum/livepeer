import { Button } from "@livepeer/ui";
import type { Metadata } from "next";

import { Alone } from "@/components/alone";
import { UnderSky } from "@/components/gateway/under-sky";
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
  const words = (
    <Alone {...said} under={any}>
      {/* Not a <Link>: a link fetched ahead of time would begin a sign-in nobody asked for. */}
      <Button asChild variant="primary" size="lg"><a href={any ? "/studio?sign-in=%2Fstudio" : "/studio/sign-in"}>Sign in</a></Button>
    </Alone>
  );
  return any ? <UnderSky>{words}</UnderSky> : words;
}
