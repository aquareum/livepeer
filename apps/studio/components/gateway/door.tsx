"use client";

import { Button, EASE_OUT_EXPO, cn, useCopied } from "@livepeer/ui";
import { ExternalLink, Plus } from "lucide-react";
import { OPENING_LINE } from "@livepeer/user-app";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { noteLeaving } from "@/lib/arrival";
import { findGatewayAction, forgetGatewayAction, signInAtAction, switchGatewayAction } from "@/lib/gateway/actions";
import type { KeptGateway } from "@/lib/gateway/kept";
import type { FoundGateway } from "@/lib/gateway/look";
import { NOT_FOUND } from "@/lib/gateway/words";
import type { GatewayNotice } from "@/lib/paths";

import { GatewayMark } from "./mark";
import { OnStage } from "./on-stage";
import { Breath, ProviderRow, WaysIn } from "./ways-in";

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
function Words({ title, children }: { title: string; children: string | null }) {
  return (
    <div className="grid w-full justify-items-center">
      <AnimatePresence initial={false}>
        <motion.div key={title} {...SWAP} className="col-start-1 row-start-1 flex flex-col items-center">
          <h1 className={cn("text-balance text-[34px] leading-[1.06] md:text-[44px]", OPENING_LINE.house)}>{title}</h1>
          {children ? <p className="mt-3 max-w-[420px] text-balance text-lead text-muted-foreground">{children}</p> : null}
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

/** The way to a gateway: an address, then the ways to sign in there. The page is Studio's, and names the gateway in small print. */
export function GatewayDoor({ used, current, start, typed, adding, back }: GatewayDoorProps) {
  const router = useRouter();
  const [view, setView] = useState<View>(() => (back ? { at: back.why, found: back.found, invitation: null } : used.length > 0 && !adding ? { at: "used" } : { at: "address" }));
  const [address, setAddress] = useState(typed);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const ways = useRef<HTMLDivElement>(null);
  const found = "found" in view ? view.found : null;
  const on = used.find((one) => one.url === current && one.signedIn);

  useEffect(() => {
    const again = (event: PageTransitionEvent) => event.persisted && setBusy(null);
    window.addEventListener("pageshow", again);
    return () => window.removeEventListener("pageshow", again);
  }, []);
  useEffect(() => {
    // The keyboard goes on to the first way in.
    if (view.at === "found") ways.current?.querySelector<HTMLElement>("[data-first]")?.focus({ preventScroll: true });
  }, [view.at]);

  const find = async (words: string, from = "find") => {
    setBusy(from);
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
    if (!one.signedIn) return find(one.url, one.url);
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
    view.at === "used" ? { title: "Choose a gateway", under: "The ones you’ve used here." }
    : view.at === "address" ? (used.length > 0 ? { title: "Connect another gateway", under: on ? `You stay on ${on.name} until you’ve signed in.` : "A gateway is the service your account is with." } : { title: "Connect to a gateway", under: "A gateway is the service your account is with." })
    : view.at === "found" ? { title: "Sign in to Livepeer Studio", under: view.invitation ? "You’re invited." : null }
    : view.at === "invitation" ? { title: "You need an invite", under: `Ask whoever runs ${view.found.name} for an invite link.` }
    : { title: "Studio isn’t allowed there yet", under: `Send this link to whoever runs ${view.found.name}. They only need to allow it once.` };

  return (
    <MotionConfig reducedMotion="user">
      <OnStage tint={found?.color ?? null}>
        <main className="relative mx-auto flex w-full max-w-[520px] flex-1 flex-col items-center justify-center px-4 pb-[16vh] pt-6 text-center">
          <Words title={words.title}>{words.under}</Words>

          {view.at === "address" ? (
            <div className="relative mt-8 w-full overflow-hidden rounded-full border border-glass-edge glass text-left">
              <form onSubmit={submit} className="flex h-[68px] items-center gap-2 pl-6 pr-3">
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
              {busy ? <Breath /> : null}
            </div>
          ) : null}

          {view.at === "found" ? (
            <motion.div ref={ways} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, delay: 0.12, ease: EASE_OUT_EXPO }} className="mt-8 w-full max-w-[360px]">
              <WaysIn gateway={view.found} any next="/studio" invitation={view.invitation} from="connect" />
              <ProviderRow name={view.found.name} onPress={() => (used.length > 0 && !adding ? setView({ at: "used" }) : toAddress())} />
            </motion.div>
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
            {problem?.kind === "failed" ? "It isn’t answering. Try again in a moment." : problem ? NOT_FOUND[problem.kind] : null}
          </p>

          <div className="mt-2 flex flex-col items-center">
            {view.at === "address" ? (
              adding && on ? <Link href="/studio" className={QUIET}>Back to {on.name}</Link>
              : used.length > 0 ? <button type="button" className={QUIET} onClick={() => { setProblem(null); setView({ at: "used" }); }}>Back</button>
              : start ? <Link href="/studio?sign-in=%2Fstudio" className={QUIET}>I don’t have a gateway</Link>
              : <a href="https://livepeer.org" className={`${QUIET} cursor-pointer!`}>I don’t have a gateway</a>
            ) : view.at === "found" ? null
            : view.at === "used" ? (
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
      </OnStage>
    </MotionConfig>
  );
}
