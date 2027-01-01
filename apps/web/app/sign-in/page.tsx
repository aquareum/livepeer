import { hasOwnBrand } from "@livepeer/config";
import { AppleMark, BrandSymbol, Button, CoinbaseMark, DiscordMark, FrameDots, GoogleMark, Input, WalletConnectMark } from "@livepeer/ui";
import { KeyRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { invitationBeyond } from "@/lib/agents/sign-in-params";
import { appBeyond } from "@/lib/agents/trusted";
import { signInMethods } from "@/lib/auth/methods";
import { returnPath } from "@/lib/auth/return-path";
import { fromDesktopWindow } from "@/lib/auth/desktop";
import { authProvider, getSession, signInAtProvider, signInConnected } from "@/lib/auth/session";
import { brandOf, instance } from "@/lib/instance";
import { developerConsole, guestsMayLook } from "@/lib/surfaces";
import { invitationIn } from "@/lib/operators/links";
import { origin } from "@/lib/origin";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  expired: "That sign-in attempt expired. Choose how to sign in again.",
  failed: "Sign-in didn’t complete. Try again, or pick another way.",
  test_only: "This instance has only its test sign-in, which works from the machine it runs on. Whoever runs it needs to connect an identity provider before anyone can sign in here.",
  closed: "This instance isn’t taking new accounts. If you already have one, sign in the way you did before.",
};

/** Said to someone who was signed in and no longer is, so the sign-in page isn't a surprise. */
const NOTICES: Record<string, string> = {
  signed_out: "You’ve been signed out. Sign in to carry on where you left off.",
};

const PROVIDERS = [
  { method: "apple", label: "Apple", Mark: AppleMark },
  { method: "coinbase", label: "Coinbase", Mark: CoinbaseMark },
  { method: "discord", label: "Discord", Mark: DiscordMark },
  { method: "google", label: "Google", Mark: GoogleMark },
  { method: "wallet", label: "a wallet (WalletConnect)", Mark: WalletConnectMark },
] as const;

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; fresh?: string; notice?: string }> }) {
  const { next: rawNext, error, fresh, notice } = await searchParams;
  const next = returnPath(rawNext);
  // Someone asked to sign in again (to join the team) is shown the ways to, signed in or not.
  const again = fresh === "1";
  if (!again && (await getSession())) redirect(next);
  // A sign-in that began on an invitation, to the team or for new people, lets a new person in whatever sign-up is set to.
  const invited = invitationIn(next) !== null || invitationBeyond(next) !== null;

  // Where the provider's own page is the sign-in page, this one is only for saying what went wrong.
  // Opened in a browser, or by another program, while the desktop app runs the instance: only the app's own window signs in.
  const elsewhere = !fromDesktopWindow(await headers());
  const atProvider = !elsewhere && (await signInAtProvider());
  const direct = `/auth/start?next=${encodeURIComponent(next)}${again ? "&fresh=1" : ""}`;
  if (atProvider && !error) redirect(direct);

  const config = await instance();
  // Someone on their way to an app the owner runs is signing in to that app, as far as they know.
  const app = await appBeyond(next, await origin());
  const name = app?.name ?? config.name;
  const connected = !elsewhere && (await signInConnected());
  const offered: string[] = atProvider || !connected ? [] : await signInMethods();
  const providers = PROVIDERS.filter((provider) => offered.includes(provider.method));
  const email = offered.includes("email");
  const passkey = offered.includes("passkey");
  const development = connected && (await authProvider()).id === "mock";
  const signUp = config.auth?.signUp ?? "open";
  const start = (method: string) => `/auth/start?method=${method}&next=${encodeURIComponent(next)}${again ? "&fresh=1" : ""}`;

  return (
    <main className="relative flex min-h-dvh items-center justify-center px-4 py-10">
      {hasOwnBrand(config) ? null : <FrameDots strength={0.8} className="top-auto h-[38%] [mask-image:linear-gradient(transparent,black_70%)]" />}
      <div className="relative w-full max-w-[420px] overflow-hidden rounded-sheet border border-hairline bg-card">
        <div className="p-8">
          <div className="flex justify-center">
            <BrandSymbol brand={brandOf(config)} className="h-6 w-auto" />
          </div>
          <h1 className="mt-6 page-title text-balance text-center">{again ? `Sign in again to ${name}` : `Sign in to ${name}`}</h1>
          {elsewhere ? (
            <p role="alert" className="mt-3 text-pretty text-center text-body text-muted-foreground">
              This belongs to the Livepeer Studio app on this computer, and only the app can sign in to it. Open the app instead.
            </p>
          ) : !connected ? (
            <p role="alert" className="mt-3 text-pretty text-center text-body text-muted-foreground">
              Nobody can sign in here yet, because no sign-in service is connected. If you run this instance, ./livepeer doctor on its server says how to connect one.
            </p>
          ) : error ? (
            <p role="alert" className="mt-3 text-center text-body text-destructive">
              {atProvider && !(error in ERRORS && error !== "failed") ? "Sign-in didn’t complete." : (ERRORS[error] ?? ERRORS.failed)}
            </p>
          ) : notice && notice in NOTICES ? (
            <p role="status" className="mt-3 text-center text-body text-muted-foreground">
              {NOTICES[notice]}
            </p>
          ) : null}

          {atProvider ? (
            <Button asChild variant="primary" size="lg" className="mt-7 w-full">
              <a href={direct}>Try again</a>
            </Button>
          ) : null}

          {providers.length > 0 ? (
            <div className="mt-7 flex gap-2">
              {providers.map(({ method, label, Mark }) => (
                <a
                  key={method}
                  href={start(method)}
                  aria-label={`Sign in with ${label}`}
                  title={`Sign in with ${label}`}
                  className="flex h-12 flex-1 items-center justify-center rounded-field border border-hairline text-foreground transition-[background-color,transform] duration-200 ease-out-expo hover:bg-hover active:scale-[0.97]"
                >
                  <Mark className="size-[22px]" />
                </a>
              ))}
            </div>
          ) : null}

          {providers.length > 0 && email ? (
            <div className="my-6 flex items-center gap-3 text-caption text-subtle-foreground">
              <span className="h-px flex-1 bg-hairline" />
              or
              <span className="h-px flex-1 bg-hairline" />
            </div>
          ) : (
            <div className="mt-6" />
          )}

          {email ? (
            <form action="/auth/start" method="get" className="flex flex-col gap-3">
              <input type="hidden" name="method" value="email" />
              <input type="hidden" name="next" value={next} />
              {again ? <input type="hidden" name="fresh" value="1" /> : null}
              <label htmlFor="email" className="text-caption font-medium">
                Email address
              </label>
              <Input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" required className="h-12 text-lead" />
              <Button type="submit" variant="primary" size="lg">
                Continue
              </Button>
            </form>
          ) : null}

          {passkey ? (
            <a href={start("passkey")} className="mt-5 flex items-center justify-center gap-2 text-body text-muted-foreground transition-colors hover:text-foreground">
              <KeyRound className="size-4" aria-hidden />
              Use a passkey instead
            </a>
          ) : null}
        </div>

        <div className="border-t border-hairline bg-muted px-8 py-5 text-center text-body text-muted-foreground">
          {invited ? <p>You’re signing in to answer an invitation. A first sign-in makes your account.</p> : null}
          {!invited && signUp === "open" && !atProvider && connected ? <p>New here? Signing in for the first time creates your account.</p> : null}
          {!invited && signUp === "invite" ? <p>This instance is invitation only. Open the link you were sent to join.</p> : null}
          {!invited && signUp === "closed" ? <p>This instance isn’t taking new accounts.</p> : null}
          {config.surfaces.app && !app ? (
            <p className="mt-1">
              Or{" "}
              <Link href="/" className="text-foreground underline underline-offset-2">
                look around without an account
              </Link>
              .
            </p>
          ) : null}
          {/* With no app there is the developer console to read, where the instance lets a guest. */}
          {!config.surfaces.app && !app && developerConsole(config.surfaces) && guestsMayLook(config.surfaces, signUp) ? (
            <p className="mt-1">
              Or{" "}
              <Link href="/developers" className="text-foreground underline underline-offset-2">
                read the docs without an account
              </Link>
              .
            </p>
          ) : null}
          {development ? (
            <p className="mt-3 border-t border-hairline pt-3 text-caption">
              Development sign-in: every method signs you in as a test user.{" "}
              <a href={start("operator")} className="text-foreground underline underline-offset-2">
                Sign in as the test owner
              </a>
              .
            </p>
          ) : null}
        </div>
      </div>
    </main>
  );
}
