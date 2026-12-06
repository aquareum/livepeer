import { invitePath } from "@livepeer/api-client/person-invitations";
import { BrandSymbol, Button } from "@livepeer/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { getSession } from "@/lib/auth/session";
import { brandOf, instance } from "@/lib/instance";
import { personInvitations } from "@/lib/invitations";

export const metadata: Metadata = { title: "You’re invited", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Why a link can't be used, in the words its page shows. One that was never made reads as one that ran out. */
const ENDED = {
  full: "This invitation is full. Ask whoever sent it for a new one.",
  expired: "This invitation no longer works. Ask whoever sent it for a new one.",
  revoked: "This invitation no longer works. Ask whoever sent it for a new one.",
  unknown: "This invitation no longer works. Ask whoever sent it for a new one.",
} as const;

/**
 * Where a link for new people opens (`docs/developer-only-instance.md`, S10). Anyone can read it: it says
 * who is inviting and nothing else about the instance. Using it is signing in, and the place on the link is
 * taken when that sign-in makes an account. Someone already signed in has nothing to do here.
 */
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const token = decodeURIComponent((await params).token);
  if (await getSession()) redirect("/");
  const [config, invitation] = await Promise.all([instance(), personInvitations().read(token)]);
  const waiting = invitation.state === "waiting";
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-[420px] overflow-hidden rounded-sheet border border-hairline bg-card">
        <div className="p-8 text-center">
          <div className="flex justify-center">
            <BrandSymbol brand={brandOf(config)} className="h-7 w-auto" />
          </div>
          <h1 className="mt-6 text-title font-semibold tracking-[-0.01em]">{waiting ? `${config.name} has invited you to make an account.` : "This invitation can’t be used"}</h1>
          {waiting ? (
            <Button asChild variant="primary" size="lg" className="mt-7 w-full">
              <a href={`/sign-in?next=${encodeURIComponent(invitePath(token))}`}>Sign in to join</a>
            </Button>
          ) : (
            <p className="mt-3 text-body text-muted-foreground">{ENDED[invitation.state]}</p>
          )}
        </div>
        <div className="border-t border-hairline bg-muted px-8 py-5 text-center text-body text-muted-foreground">
          {waiting ? (
            <p>A first sign-in makes your account.</p>
          ) : (
            <p>
              Already have an account?{" "}
              <Link href="/sign-in" className="text-foreground underline underline-offset-2">
                Sign in
              </Link>
              .
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
