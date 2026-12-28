"use client";

import type { SignInMethodName } from "@livepeer/api-client/types";
import { AppleMark, CoinbaseMark, DiscordMark, EASE_OUT_EXPO, GoogleMark, Popover, PopoverContent, PopoverTrigger, WalletConnectMark, cn } from "@livepeer/ui";
import { useSignInDoor } from "@livepeer/user-app";
import { Check, Info, KeyRound, Link2, Mail } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState, type ComponentType, type SVGProps } from "react";

import { listGatewaysAction, signInAtAction, type Offered } from "@/lib/gateway/actions";
import { noteLeaving } from "@/lib/arrival";
import { WAY_NAME, priceSentence, waysIn } from "@/lib/ways";

import { GatewayMark } from "./mark";

const MARKS: Record<SignInMethodName, ComponentType<SVGProps<SVGSVGElement>>> = { google: GoogleMark, apple: AppleMark, discord: DiscordMark, coinbase: CoinbaseMark, wallet: WalletConnectMark, email: Mail, passkey: KeyRound };

const FACE = {
  initial: { opacity: 0, y: 8, filter: "blur(4px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.42, ease: EASE_OUT_EXPO } },
  exit: { opacity: 0, filter: "blur(3px)", transition: { duration: 0.12 } },
} as const;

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
  /** The page to come back to. */
  next: string;
}

/**
 * What the box asks someone who isn't signed in: how they'd like to be, on which gateway. The ways in open the gateway's
 * own page or its provider's, so nothing secret is ever typed here.
 */
export function SignInQuestion({ gateway, methods, any, next }: SignInQuestionProps) {
  const asking = useSignInDoor()?.asking ?? null;
  const [listing, setListing] = useState(false);
  const [offered, setOffered] = useState<Offered[] | null>(null);
  const [chosen, setChosen] = useState<Offered | null>(null);
  const [opening, setOpening] = useState<SignInMethodName | "any" | null>(null);
  const [failed, setFailed] = useState(false);
  const face = useRef<HTMLDivElement>(null);
  const asked = useRef(false);

  // Read the first time it opens, so the list is there by the time it is wanted.
  useEffect(() => {
    if (asking === null) {
      setListing(false);
      return;
    }
    if (any && !asked.current) {
      asked.current = true;
      void listGatewaysAction().then(setOffered, () => setOffered([]));
    }
    const focusing = setTimeout(() => face.current?.querySelector<HTMLElement>("[data-first]")?.focus({ preventScroll: true }), 400);
    return () => clearTimeout(focusing);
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
    setTimeout(() => setListing(false), 260);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div ref={face} className="mx-3.5 mt-1 border-t border-hairline pt-6 md:pt-[18px]">
        <AnimatePresence mode="popLayout" initial={false}>
          {listing ? (
            <motion.div key="list" {...FACE} className="pb-2">
              <div className="flex items-center justify-between">
                <h2 className="text-[17px] font-semibold leading-6 tracking-[-0.01em]">Choose a gateway</h2>
                <button type="button" onClick={() => setListing(false)} className="-my-2.5 h-11 px-2 text-body text-muted-foreground transition-colors hover:text-foreground">Back</button>
              </div>
              <ul className="-mx-2.5 mt-2.5 grid max-h-[min(44dvh,340px)] gap-0.5 overflow-y-auto">
                {offered === null
                  ? [0, 1].map((n) => <li key={n} aria-hidden className="flex h-[60px] items-center gap-3 px-2.5"><span className="size-9 animate-breathe rounded-[11px] bg-secondary" /><span className="h-3 w-32 animate-breathe rounded-full bg-secondary" /></li>)
                  : offered.map((one, index) => {
                      const current = one.url === at.url;
                      return (
                        <li key={one.url}>
                          <button type="button" {...(index === 0 ? { "data-first": true } : {})} aria-pressed={current} onClick={() => choose(one)} className={cn("flex min-h-[60px] w-full items-center gap-3 rounded-field px-2.5 py-2 text-left transition-[background-color,scale] duration-200 ease-out-expo hover:bg-hover active:scale-[0.99] md:min-h-14", current && "bg-hover")}>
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
                  <Link href="/studio/gateway" className="flex min-h-14 w-full items-center gap-3 rounded-field px-2.5 py-2 text-body font-medium transition-colors duration-200 hover:bg-hover">
                    <span aria-hidden className="inline-flex size-9 items-center justify-center rounded-[11px] bg-active text-muted-foreground"><Link2 className="size-[18px]" strokeWidth={1.75} /></span>
                    Use an address or invite
                  </Link>
                </li>
              </ul>
            </motion.div>
          ) : (
            <motion.div key="ask" {...FACE} className={any ? "pb-1" : "pb-4"}>
              <div className="md:flex md:items-baseline md:justify-between md:gap-3">
                <h2 className="text-[21px] font-semibold leading-7 tracking-[-0.01em] md:text-[17px] md:leading-6">{asking === "enter" ? "Sign in or sign up" : "Sign in to make this"}</h2>
                {listed ? <p className="mt-0.5 text-[15px] leading-[22px] text-muted-foreground md:mt-0 md:text-body">{priceSentence(listed.price)}</p> : null}
              </div>
              <div className="mt-5 grid gap-2.5 md:mt-3.5 md:auto-cols-fr md:grid-flow-col md:gap-2">
                {(ways.length > 0 ? ways : [null]).map((way, index) => {
                  const Mark = way ? MARKS[way] : null;
                  const mine = opening === (way ?? "any");
                  return (
                    <button
                      key={way ?? "any"}
                      type="button"
                      {...(index === 0 ? { "data-first": true } : {})}
                      aria-label={way ? `Continue with ${WAY_NAME[way]}` : "Continue"}
                      aria-busy={mine}
                      disabled={opening !== null}
                      onClick={() => void open(way)}
                      className={cn(
                        "relative inline-flex h-[52px] items-center justify-center gap-2.5 overflow-hidden whitespace-nowrap rounded-full text-lead font-medium transition-[background-color,opacity,scale] duration-200 ease-out-expo active:scale-[0.97] md:h-12 md:text-[15px]",
                        index === 0 ? "bg-primary text-primary-foreground hover:bg-primary/88" : "bg-active text-foreground hover:bg-hover",
                        opening !== null && !mine && "opacity-30",
                      )}
                    >
                      {Mark ? <Mark aria-hidden className="size-[18px] shrink-0" /> : null}
                      {mine ? "Opening" : way ? <span><span className="md:hidden">Continue with </span><span className="md:inline-block md:first-letter:uppercase">{WAY_NAME[way].replace(/^a /, "")}</span></span> : "Continue"}
                      {mine ? <Breath /> : null}
                    </button>
                  );
                })}
              </div>
              {failed ? <p role="alert" className="mt-3 text-caption text-destructive">{at.name} isn’t answering. Try again in a moment.</p> : null}
              {any ? (
                <div className="mt-2.5 flex items-center justify-between gap-3 text-[13px] text-muted-foreground md:mt-1">
                  <Popover>
                    <PopoverTrigger className="flex h-11 min-w-0 items-center gap-1.5 transition-colors hover:text-foreground data-[state=open]:text-foreground">
                      <span className="truncate">Hosted by {at.name}</span>
                      <Info aria-label="What that means" className="size-[15px] shrink-0 opacity-80" strokeWidth={1.75} />
                    </PopoverTrigger>
                    <PopoverContent align="center" className="w-[232px] px-3.5 py-3 text-[13px] leading-[19px]">
                      <p>{at.name} runs the service that makes your videos.</p>
                      {listed?.terms || listed?.privacy ? (
                        <p className="-mb-2 flex gap-4 text-muted-foreground">
                          {listed.terms ? <a href={listed.terms} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center transition-colors hover:text-foreground">Terms</a> : null}
                          {listed.privacy ? <a href={listed.privacy} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center transition-colors hover:text-foreground">Privacy</a> : null}
                        </p>
                      ) : null}
                    </PopoverContent>
                  </Popover>
                  {offered?.length === 0 ? (
                    <Link href="/studio/gateway" className="inline-flex h-11 shrink-0 items-center transition-colors hover:text-foreground">Change gateway</Link>
                  ) : (
                    <button type="button" onClick={() => setListing(true)} className="h-11 shrink-0 transition-colors hover:text-foreground">Change gateway</button>
                  )}
                </div>
              ) : null}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
