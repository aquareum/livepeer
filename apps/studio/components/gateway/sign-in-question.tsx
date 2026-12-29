"use client";

import type { SignInMethodName } from "@livepeer/api-client/types";
import { AppleMark, CoinbaseMark, DiscordMark, GoogleMark, WalletConnectMark, Welcome, cn, useCopied } from "@livepeer/ui";
import { useSignInDoor } from "@livepeer/user-app";
import { ArrowUpRight, Check, ChevronDown, Copy, KeyRound, Link2, Mail, Server } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ComponentType, type SVGProps } from "react";

import { listGatewaysAction, signInAtAction, type Offered } from "@/lib/gateway/actions";
import { noteLeaving } from "@/lib/arrival";
import { setUpByHand, setUpLine } from "@/lib/links";
import { WAY_NAME, priceSentence, waysIn } from "@/lib/ways";

import { GatewayMark } from "./mark";

const MARKS: Record<SignInMethodName, ComponentType<SVGProps<SVGSVGElement>>> = { google: GoogleMark, apple: AppleMark, discord: DiscordMark, coinbase: CoinbaseMark, wallet: WalletConnectMark, email: Mail, passkey: KeyRound };

const OTHER_ROW = "flex min-h-14 w-full items-center gap-3 rounded-field px-2.5 py-2 text-body font-medium transition-colors duration-200 hover:bg-hover";
const OTHER_MARK = "inline-flex size-9 items-center justify-center rounded-[11px] bg-active text-muted-foreground";
const PROVIDER_ROW = "mt-2 flex h-11 w-full items-center gap-1.5 text-[13px] text-muted-foreground transition-colors duration-200 hover:text-foreground";

const TITLE = { ways: "Sign in", list: "Gateway provider", own: "Run your own" };

/** One line for someone's agent, which does the rest with them, or the guide to read. */
function OwnGateway({ from, onBack }: { from: string; onBack: () => void }) {
  const line = setUpLine(from);
  const { copied, copy } = useCopied(line);
  return (
    <div className="animate-[fade-in_200ms_ease-out]">
      <p className="select-all rounded-field border border-hairline bg-foreground/[0.06] px-4 py-3.5 font-mono text-[13px] leading-5 [overflow-wrap:anywhere]">{line}</p>
      <button type="button" autoFocus onClick={copy} className="mt-2 inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-full bg-primary text-[15px] font-medium text-primary-foreground transition-[background-color,scale] duration-200 ease-out-expo hover:bg-primary/88 active:scale-[0.97]">
        {copied ? <Check aria-hidden className="size-[18px]" strokeWidth={2} /> : <Copy aria-hidden className="size-[18px]" strokeWidth={1.75} />}
        <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
      </button>
      <div className="mt-2 flex h-11 items-center justify-between text-[13px] text-muted-foreground">
        <button type="button" onClick={onBack} className="h-11 transition-colors hover:text-foreground">Back</button>
        <a href={setUpByHand(from)} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-1 transition-colors hover:text-foreground">Set it up by hand<ArrowUpRight aria-label="Opens in a new tab" className="size-[15px]" strokeWidth={1.75} /></a>
      </div>
    </div>
  );
}

/** Under a control that is waiting for an answer from somewhere else. */
export function Breath() {
  return <span aria-hidden className="absolute inset-x-7 bottom-0 h-px animate-breathe bg-gradient-to-r from-transparent via-current to-transparent" />;
}

export interface SignInQuestionProps {
  /** The gateway Studio is on. */
  gateway: { url: string; name: string };
  methods: SignInMethodName[];
  /** Whether it can be another one. */
  any: boolean;
  /** The gateway whose guide an agent reads to set up another one. One this Studio was started with, never one somebody typed. */
  setUpFrom: string | null;
  /** The page to come back to. */
  next: string;
  /** The picture behind Home, for the window's colour. */
  sky: { image: string; tint: string | null } | null;
}

/**
 * The window that asks someone who isn't signed in how they'd like to be. It names a gateway only in
 * small print, until they ask to change it. The ways in open the gateway's own page or its provider's, so nothing secret is ever typed here.
 */
export function SignInQuestion({ gateway, methods, any, setUpFrom, next, sky }: SignInQuestionProps) {
  const door = useSignInDoor();
  const asking = door?.asking ?? null;
  const [view, setView] = useState<"ways" | "list" | "own">("ways");
  const [offered, setOffered] = useState<Offered[] | null>(null);
  const [chosen, setChosen] = useState<Offered | null>(null);
  const [opening, setOpening] = useState<SignInMethodName | "any" | null>(null);
  const [failed, setFailed] = useState(false);
  const asked = useRef(false);

  // Read the first time it opens, so the list is there by the time it is wanted.
  useEffect(() => {
    if (asking === null) return;
    setView("ways");
    if (any && !asked.current) {
      asked.current = true;
      void listGatewaysAction().then(setOffered, () => setOffered([]));
    }
  }, [asking, any]);
  // The browser's back button shows this page as it was left, still opening.
  useEffect(() => {
    const back = (event: PageTransitionEvent) => event.persisted && setOpening(null);
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);

  const at = chosen ?? { ...gateway, methods };
  const listed = chosen ?? offered?.find(({ url }) => url === gateway.url) ?? null;
  const ways = waysIn(at.methods);

  const open = async (method: SignInMethodName | null) => {
    setOpening(method ?? "any");
    setFailed(false);
    noteLeaving("box");
    if (!any) return window.location.assign(`/studio/sign-in?${new URLSearchParams({ next, ...(method ? { method } : {}) })}`);
    const page = await signInAtAction({ gateway: at.url, next, ...(method ? { method } : {}) }).catch(() => null);
    if (page) return window.location.assign(page);
    setOpening(null);
    setFailed(true);
  };

  const choose = (one: Offered) => {
    setChosen(one);
    setFailed(false);
    // Long enough to see the tick arrive.
    setTimeout(() => setView("ways"), 260);
  };

  const provider = (
    <>
      <span className="shrink-0">Gateway provider</span>
      <span className="ml-auto truncate">{at.name}</span>
      <ChevronDown aria-hidden className="-mr-0.5 size-4 shrink-0" strokeWidth={1.75} />
    </>
  );

  return (
    <Welcome
      open={asking !== null}
      onOpenChange={(open) => !open && door?.close()}
      title={TITLE[view]}
      description={view === "list" ? "Who your account is with." : view === "own" ? "Paste this into Claude Code or another agent, and it sets one up with you." : listed ? priceSentence(listed.price) : undefined}
      sky={sky && { image: sky.image, tint: chosen ? chosen.color : sky.tint }}
    >
      {view === "own" && setUpFrom ? (
        <OwnGateway from={setUpFrom} onBack={() => setView("list")} />
      ) : view === "list" ? (
        <div className="animate-[fade-in_200ms_ease-out]">
          <ul className="-mx-2 grid max-h-[min(54dvh,400px)] gap-0.5 overflow-y-auto">
            {offered === null
              ? [0, 1].map((n) => <li key={n} aria-hidden className="flex h-[60px] items-center gap-3 px-2.5"><span className="size-9 animate-breathe rounded-[11px] bg-secondary" /><span className="h-3 w-32 animate-breathe rounded-full bg-secondary" /></li>)
              : offered.map((one) => {
                  const current = one.url === at.url;
                  return (
                    <li key={one.url}>
                      <button type="button" aria-pressed={current} onClick={() => choose(one)} className={cn("flex min-h-[60px] w-full items-center gap-3 rounded-field px-2.5 py-2 text-left transition-[background-color,scale] duration-200 ease-out-expo hover:bg-hover active:scale-[0.99] md:min-h-14", current && "bg-hover")}>
                        <GatewayMark gateway={one} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-body font-medium">{one.name}</span>
                          <span className="block truncate text-caption text-muted-foreground">{one.price}</span>
                        </span>
                        {one.recommended ? <span className="shrink-0 text-caption text-muted-foreground">Recommended</span> : null}
                        <Check aria-hidden className={cn("size-[18px] shrink-0 transition-[opacity,scale] duration-300 ease-out-expo", current ? "opacity-100" : "scale-50 opacity-0")} strokeWidth={2} />
                      </button>
                    </li>
                  );
                })}
            <li className={cn(offered?.length !== 0 && "mt-1.5 border-t border-hairline pt-1.5")}>
              <Link href="/studio/gateway" className={OTHER_ROW}>
                <span aria-hidden className={OTHER_MARK}><Link2 className="size-[18px]" strokeWidth={1.75} /></span>
                Use an address or invite
              </Link>
            </li>
            {setUpFrom ? (
              <li>
                <button type="button" onClick={() => setView("own")} className={cn(OTHER_ROW, "text-left")}>
                  <span aria-hidden className={OTHER_MARK}><Server className="size-[18px]" strokeWidth={1.75} /></span>
                  Run your own
                </button>
              </li>
            ) : null}
          </ul>
          <div className="mt-1 flex h-11 items-center gap-4 text-[13px] text-muted-foreground">
            <button type="button" onClick={() => setView("ways")} className="mr-auto h-11 transition-colors hover:text-foreground">Back</button>
            {listed?.terms ? <a href={listed.terms} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center transition-colors hover:text-foreground">Terms</a> : null}
            {listed?.privacy ? <a href={listed.privacy} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center transition-colors hover:text-foreground">Privacy</a> : null}
          </div>
        </div>
      ) : (
        <div className={cn("animate-[fade-in_200ms_ease-out]", !any && "pb-4")}>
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
          {failed ? <p role="alert" className="mt-3 text-center text-caption text-destructive">{at.name} isn’t answering. Try again in a moment.</p> : null}
        {any ? (
          offered?.length === 0 ? (
            <Link href="/studio/gateway" className={PROVIDER_ROW}>{provider}</Link>
          ) : (
            <button type="button" onClick={() => setView("list")} className={PROVIDER_ROW}>{provider}</button>
          )
        ) : null}
        </div>
      )}
    </Welcome>
  );
}
