"use client";

import { BrandBadge, BrandWordmark, Button, EASE_OUT_EXPO, cn, useCopied } from "@livepeer/ui";
import { HomeBackdrop } from "@livepeer/user-app";
import { ExternalLink, Plus } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { noteLeaving } from "@/lib/arrival";
import { STUDIO_BRAND, STUDIO_SKY } from "@/lib/brand";
import { findGatewayAction, forgetGatewayAction, signInAtAction, switchGatewayAction } from "@/lib/gateway/actions";
import type { KeptGateway } from "@/lib/gateway/kept";
import type { FoundGateway } from "@/lib/gateway/look";
import type { GatewayNotice } from "@/lib/paths";

import { GatewayMark } from "./mark";
import { Breath } from "./sign-in-question";

type Used = KeptGateway & { signedIn: boolean };
type View =
  | { at: "used" }
  | { at: "address" }
  | { at: "found"; found: FoundGateway; invitation: string | null }
  | { at: GatewayNotice; found: FoundGateway; invitation: string | null };
type Problem = { kind: "none" | "old" | "failed" } | { kind: "here"; url: string };

const QUIET = "inline-flex h-11 items-center gap-1.5 rounded-full px-4 text-body text-muted-foreground transition-colors duration-200 hover:text-foreground";
const SWAP = {
  initial: { opacity: 0, y: 12, filter: "blur(5px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)" },
  exit: { opacity: 0, y: -12, filter: "blur(5px)" },
  transition: { duration: 0.5, ease: EASE_OUT_EXPO },
} as const;
const hostOf = (url: string) => new URL(url).host;

/** The words over it all. When they change, only they move. */
function Words({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid w-full justify-items-center">
      <AnimatePresence initial={false}>
        <motion.div key={title} {...SWAP} className="col-start-1 row-start-1 flex flex-col items-center">
          <h1 className="text-balance text-[32px] font-semibold leading-[1.1] tracking-[-0.02em] md:text-display">{title}</h1>
          <p className="mt-3 max-w-[420px] text-balance text-lead text-muted-foreground">{children}</p>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function CopyLink({ link }: { link: string }) {
  const { copied, copy } = useCopied(link);
  return (
    <div className="glass mt-8 flex h-14 w-full items-center gap-2 rounded-full border border-glass-edge pl-6 pr-2 text-left">
      <code className="min-w-0 flex-1 truncate font-mono text-[13px]">{link.replace(/^https?:\/\//, "")}</code>
      <Button variant="primary" onClick={copy} className="w-[88px]">{copied ? "Copied" : "Copy"}</Button>
    </div>
  );
}

export interface GatewayDoorProps {
  /** The ones used in this browser, the latest first. */
  used: Used[];
  current: string | null;
  /** Whether Studio starts on a gateway of its own, for someone who has none. */
  start: boolean;
  typed: string;
  /** Straight to an address, though there are others already. */
  adding: boolean;
  /** They were at a gateway, and are back without being signed in. */
  back: { why: GatewayNotice; found: FoundGateway } | null;
}

/** The way to a gateway: its address turns into the gateway itself, and signing in happens there. */
export function GatewayDoor({ used, current, start, typed, adding, back }: GatewayDoorProps) {
  const router = useRouter();
  const [view, setView] = useState<View>(() => (back ? { at: back.why, found: back.found, invitation: null } : used.length > 0 && !adding ? { at: "used" } : { at: "address" }));
  const [address, setAddress] = useState(typed);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const signInButton = useRef<HTMLButtonElement>(null);
  const found = "found" in view ? view.found : null;
  const on = used.find((one) => one.url === current && one.signedIn);
  const field = view.at === "address" || view.at === "found";

  useEffect(() => {
    const again = (event: PageTransitionEvent) => event.persisted && setBusy(null);
    window.addEventListener("pageshow", again);
    return () => window.removeEventListener("pageshow", again);
  }, []);
  useEffect(() => {
    // Enter twice is found, then signed in.
    if (view.at === "found") signInButton.current?.focus({ preventScroll: true });
  }, [view.at]);

  const find = async (words: string) => {
    setBusy("find");
    setProblem(null);
    const answer = await findGatewayAction(words).catch(() => ({ problem: "none" as const }));
    setBusy(null);
    if ("here" in answer) return setProblem({ kind: "here", url: answer.here });
    if ("problem" in answer) return setProblem({ kind: answer.problem });
    setView({ at: answer.found.allowed ? "found" : "not-allowed", found: answer.found, invitation: answer.invitation });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (problem?.kind === "here") return window.location.assign(`${problem.url}/studio`);
    if (address.trim()) void find(address);
    else input.current?.focus();
  };
  const signIn = async (gateway: string, invitation: string | null) => {
    setBusy(gateway);
    setProblem(null);
    noteLeaving("connect");
    const page = await signInAtAction({ gateway, next: "/studio", ...(invitation ? { invitation } : {}) }).catch(() => null);
    if (page) return window.location.assign(page);
    setBusy(null);
    setProblem({ kind: "failed" });
  };
  const open = async (one: Used) => {
    if (!one.signedIn) return signIn(one.url, null);
    setBusy(one.url);
    setProblem(null);
    const { switched } = await switchGatewayAction(one.url).catch(() => ({ switched: false }));
    if (switched) return router.push("/studio");
    setBusy(null);
    setProblem({ kind: "failed" });
  };
  const forget = async (one: Used) => {
    setBusy(one.url);
    await forgetGatewayAction(one.url).catch(() => undefined);
    setBusy(null);
    if (used.length === 1) setView({ at: "address" });
    router.refresh();
  };
  const toAddress = () => {
    setProblem(null);
    setView({ at: "address" });
    setTimeout(() => input.current?.focus(), 60);
  };

  const words =
    view.at === "used" ? { title: "Choose a gateway", under: "The ones you’ve used in this browser." }
    : view.at === "address" ? (used.length > 0 ? { title: "Connect another gateway", under: on ? `You stay on ${on.name} until you’ve signed in.` : "A gateway connects you to the GPUs that make your videos." } : { title: "Connect to a gateway", under: "A gateway connects you to the GPUs that make your videos." })
    : view.at === "found" ? { title: `Make video with ${view.found.name}`, under: view.invitation ? `You’re invited. Sign in at ${hostOf(view.found.url)} and you’ll come straight back here.` : "Sign in with your account there." }
    : view.at === "invitation" ? { title: `You need an invite to ${view.found.name}`, under: `Ask whoever runs ${view.found.name} for an invite link.` }
    : { title: `${view.found.name} hasn’t allowed this Studio yet`, under: `Send this link to whoever runs ${view.found.name}. They only need to allow it once.` };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative flex min-h-dvh flex-col overflow-hidden bg-panel text-foreground">
        <HomeBackdrop {...STUDIO_SKY} tint={found?.color ?? null} />
        <header className="relative z-10 flex h-16 items-center px-4 md:px-5">
          <Link href="/studio" aria-label="Livepeer Studio home" className="inline-flex h-10 items-center gap-2.5 rounded-full">
            <BrandWordmark brand={STUDIO_BRAND} className="h-[14px] w-auto shrink-0" />
            <BrandBadge label="Studio" />
          </Link>
        </header>
        <main className="relative mx-auto flex w-full max-w-[520px] flex-1 flex-col items-center justify-center px-4 pb-[16vh] pt-6 text-center">
          {view.at === "invitation" || view.at === "not-allowed" ? <GatewayMark gateway={view.found} className="mb-6 size-14 rounded-[18px] text-[22px]" /> : null}
          <Words title={words.title}>{words.under}</Words>

          {field ? (
            <div className="relative mt-8 grid h-[68px] w-full grid-cols-[minmax(0,1fr)] items-center overflow-hidden rounded-full border border-glass-edge glass text-left">
              <form onSubmit={submit} inert={view.at === "found"} className={cn("col-start-1 row-start-1 flex items-center gap-2 pl-6 pr-3 transition-[opacity,filter] duration-300", view.at === "found" && "opacity-0 blur-[4px]")}>
                <input
                  ref={input}
                  value={address}
                  onChange={(event) => {
                    setAddress(event.target.value);
                    setProblem(null);
                  }}
                  aria-label="Gateway address or invite link"
                  aria-invalid={problem?.kind === "none"}
                  aria-describedby="gateway-problem"
                  placeholder="Address or invite link"
                  inputMode="url"
                  autoCapitalize="off"
                  autoComplete="off"
                  spellCheck={false}
                  autoFocus
                  className="h-14 min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-subtle-foreground"
                />
                <Button type="submit" variant="primary" className="h-11 px-5 text-[15px]" disabled={busy !== null}>{busy === "find" ? "Looking" : problem?.kind === "here" ? "Open" : "Connect"}</Button>
              </form>
              <AnimatePresence initial={false}>
                {view.at === "found" ? (
                  <motion.div key="found" exit={{ opacity: 0, transition: { duration: 0.15 } }} className="col-start-1 row-start-1 flex min-w-0 items-center gap-3 pl-3.5 pr-3">
                    <motion.span initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.55, ease: EASE_OUT_EXPO }} className="flex"><GatewayMark gateway={view.found} className="size-10 rounded-[13px]" /></motion.span>
                    <motion.span initial={{ opacity: 0, x: -10, filter: "blur(4px)" }} animate={{ opacity: 1, x: 0, filter: "blur(0px)" }} transition={{ duration: 0.55, delay: 0.06, ease: EASE_OUT_EXPO }} className="min-w-0 flex-1">
                      <span className="block truncate text-lead font-medium">{view.found.name}</span>
                      <span className="block truncate text-caption text-muted-foreground">{hostOf(view.found.url)}</span>
                    </motion.span>
                    <motion.span initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.55, delay: 0.12, ease: EASE_OUT_EXPO }}>
                      <Button ref={signInButton} variant="primary" className="h-11 px-5 text-[15px]" disabled={busy !== null} onClick={() => void signIn(view.found.url, view.invitation)}>{busy ? "Opening" : "Sign in"}</Button>
                    </motion.span>
                  </motion.div>
                ) : null}
              </AnimatePresence>
              {busy ? <Breath /> : null}
            </div>
          ) : null}

          {view.at === "not-allowed" ? <CopyLink link={`${view.found.url}/connect/studio`} /> : null}

          {view.at === "used" ? (
            <ul className="mt-8 w-full overflow-hidden rounded-card border border-glass-edge bg-popover p-1.5 text-left shadow-float">
              {used.map((one) => (
                <li key={one.url} className="flex items-center gap-1">
                  <button type="button" disabled={busy !== null || editing} aria-current={one.url === current ? "true" : undefined} onClick={() => void open(one)} className="relative flex min-h-[60px] min-w-0 flex-1 items-center gap-3 overflow-hidden rounded-field px-2.5 py-2 text-left transition-colors duration-200 enabled:hover:bg-hover">
                    <GatewayMark gateway={one} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body font-medium">{one.name}</span>
                      <span className="block truncate text-caption text-muted-foreground">{hostOf(one.url)}</span>
                    </span>
                    {busy === one.url && !editing ? <span role="status" className="text-caption text-muted-foreground">Opening</span> : one.signedIn || editing ? null : <span className="inline-flex h-6 items-center rounded-full bg-secondary px-2.5 text-[11px] font-medium text-secondary-foreground">Sign in</span>}
                    {busy === one.url && !editing ? <Breath /> : null}
                  </button>
                  {editing ? <Button variant="ghost" aria-label={`Remove ${one.name}`} disabled={busy !== null} onClick={() => void forget(one)}>Remove</Button> : null}
                </li>
              ))}
              <li className="mt-1.5 border-t border-hairline pt-1.5">
                <button type="button" onClick={toAddress} className="flex min-h-14 w-full items-center gap-3 rounded-field px-2.5 text-left text-body font-medium transition-colors duration-200 hover:bg-hover">
                  <span aria-hidden className="inline-flex size-9 items-center justify-center rounded-[11px] bg-active text-muted-foreground"><Plus className="size-[18px]" strokeWidth={1.75} /></span>
                  Connect another gateway
                </button>
              </li>
            </ul>
          ) : null}

          <p id="gateway-problem" role="status" className={cn("mt-3 min-h-5 text-balance text-body text-muted-foreground", problem && problem.kind !== "here" && "text-destructive")}>
            {problem?.kind === "none" ? "No gateway answered there. Check the spelling."
              : problem?.kind === "old" ? "This gateway needs an update. Ask whoever runs it."
              : problem?.kind === "here" ? "That’s on your computer or network, so it opens in its own Studio."
              : problem?.kind === "failed" ? "It isn’t answering. Try again in a moment." : null}
          </p>

          <div className="mt-2 flex flex-col items-center">
            {view.at === "address" ? (
              adding && on ? <Link href="/studio" className={QUIET}>Back to {on.name}</Link>
              : used.length > 0 ? <button type="button" className={QUIET} onClick={() => { setProblem(null); setView({ at: "used" }); }}>Back</button>
              : start ? <Link href="/studio" className={QUIET}>I don’t have a gateway</Link>
              : <a href="https://livepeer.org" className={QUIET}>I don’t have a gateway</a>
            ) : view.at === "found" ? (
              <button type="button" className={QUIET} onClick={toAddress}>Use a different one</button>
            ) : view.at === "used" ? (
              <button type="button" className={QUIET} onClick={() => setEditing(!editing)}>{editing ? "Done" : "Edit"}</button>
            ) : view.at === "invitation" ? (
              <>
                <Button variant="primary" size="lg" disabled={busy !== null} onClick={() => void signIn(view.found.url, null)}>{busy ? "Opening" : "Use a different account"}</Button>
                <button type="button" className={cn(QUIET, "mt-2")} onClick={toAddress}>Find another gateway</button>
              </>
            ) : (
              <>
                <Button variant="outline" size="lg" disabled={busy !== null} onClick={() => void find(view.found.url)}>{busy ? "Checking" : "Try again"}</Button>
                <a href={`${view.found.url}/studio`} className={cn(QUIET, "mt-2")}>Use {view.found.name}’s own Studio<ExternalLink aria-hidden className="size-3.5" strokeWidth={1.75} /></a>
              </>
            )}
          </div>
        </main>
      </div>
    </MotionConfig>
  );
}
