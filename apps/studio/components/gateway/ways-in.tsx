"use client";

import type { SignInMethodName } from "@livepeer/api-client/types";
import { AppleMark, CoinbaseMark, DiscordMark, GoogleMark, WalletConnectMark, cn } from "@livepeer/ui";
import { ChevronDown, KeyRound, Mail } from "lucide-react";
import { useEffect, useState, type ComponentType, type SVGProps } from "react";

import { noteLeaving, type Arrival } from "@/lib/arrival";
import { signInAtAction } from "@/lib/gateway/actions";
import { WAY_NAME, waysIn } from "@/lib/ways";

const MARKS: Record<SignInMethodName, ComponentType<SVGProps<SVGSVGElement>>> = { google: GoogleMark, apple: AppleMark, discord: DiscordMark, coinbase: CoinbaseMark, wallet: WalletConnectMark, email: Mail, passkey: KeyRound };

/** Under a control that is waiting for an answer from somewhere else. */
export function Breath() {
  return <span aria-hidden className="absolute inset-x-7 bottom-0 h-px animate-breathe bg-gradient-to-r from-transparent via-current to-transparent" />;
}

/** Who the account is with, in small print under the ways in. Pressing it chooses another. */
export function ProviderRow({ name, onPress }: { name: string; onPress: () => void }) {
  return (
    <button type="button" onClick={onPress} className="mt-2 flex h-11 w-full items-center gap-1.5 text-[13px] text-muted-foreground transition-colors duration-200 hover:text-foreground">
      <span className="shrink-0">Gateway provider</span>
      <span className="ml-auto truncate">{name}</span>
      <ChevronDown aria-hidden className="-mr-0.5 size-4 shrink-0" strokeWidth={1.75} />
    </button>
  );
}

export interface WaysInProps {
  gateway: { url: string; name: string; methods: SignInMethodName[] };
  /** Whether it is one somebody chose, or the only one this Studio has. */
  any: boolean;
  /** The page to come back to. */
  next: string;
  /** What lets them make an account there, when it takes one. */
  invitation?: string | null;
  from: Arrival;
}

/** The ways to sign in at a gateway. Each opens the gateway's own page or its provider's, so nothing secret is ever typed here. */
export function WaysIn({ gateway, any, next, invitation = null, from }: WaysInProps) {
  const [opening, setOpening] = useState<SignInMethodName | "any" | null>(null);
  const [failed, setFailed] = useState(false);
  // The browser's back button shows this page as it was left, still opening.
  useEffect(() => {
    const back = (event: PageTransitionEvent) => event.persisted && setOpening(null);
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);

  const open = async (method: SignInMethodName | null) => {
    setOpening(method ?? "any");
    setFailed(false);
    noteLeaving(from);
    if (!any) return window.location.assign(`/studio/sign-in?${new URLSearchParams({ next, ...(method ? { method } : {}) })}`);
    const page = await signInAtAction({ gateway: gateway.url, next, ...(method ? { method } : {}), ...(invitation ? { invitation } : {}) }).catch(() => null);
    if (page) return window.location.assign(page);
    setOpening(null);
    setFailed(true);
  };

  const ways = waysIn(gateway.methods);
  return (
    <>
      <div className="grid gap-2">
        {(ways.length > 0 ? ways : [null]).map((way, index) => {
          const Mark = way ? MARKS[way] : null;
          const mine = opening === (way ?? "any");
          return (
            <button
              key={way ?? "any"}
              type="button"
              {...(index === 0 ? { "data-first": true } : {})}
              aria-busy={mine}
              disabled={opening !== null}
              onClick={() => void open(way)}
              className={cn(
                "relative inline-flex h-12 items-center justify-center gap-2.5 overflow-hidden whitespace-nowrap rounded-full text-[15px] font-medium transition-[background-color,opacity,scale] duration-200 ease-out-expo active:scale-[0.97]",
                index === 0 ? "bg-primary text-primary-foreground hover:bg-primary/88" : "border border-hairline bg-foreground/[0.06] text-foreground hover:bg-foreground/[0.1]",
                opening !== null && !mine && "opacity-30",
              )}
            >
              {Mark ? <Mark aria-hidden className="size-[18px] shrink-0" /> : null}
              {mine ? "Opening" : way ? `Continue with ${WAY_NAME[way]}` : "Continue"}
              {mine ? <Breath /> : null}
            </button>
          );
        })}
      </div>
      {failed ? <p role="alert" className="mt-3 text-center text-caption text-destructive">{gateway.name} isn’t answering. Try again in a moment.</p> : null}
    </>
  );
}
