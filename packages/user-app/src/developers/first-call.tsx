"use client";

import type { ApiKey, FirstCall } from "@livepeer/api-client/types";
import { EASE_OUT_EXPO, StatusPill, cn } from "@livepeer/ui";
import { Check, LoaderCircle, TriangleAlert } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef } from "react";

import { useMoney } from "../shell/money";
import { offeringLabel } from "../lib/offering";

const ASK_EVERY_MS = 3000;
/** After this long whoever made the key has gone on to something else, and the page stops asking. */
const ASK_FOR_MS = 30 * 60_000;

/** Whether anything more could be learnt: a call that made something is the last word. */
const settled = (call: FirstCall | null): boolean => call !== null && call.app !== null && call.refused === null;

/** Asks how a key that was just made stands, while the page is looked at, until something has been made with it. */
export function useFirstCall<Key extends ApiKey>(id: string | null, read: (id: string) => Promise<Key | null>, onUsed: (key: Key) => void): void {
  const latest = useRef({ read, onUsed });
  useEffect(() => {
    latest.current = { read, onUsed };
  });
  useEffect(() => {
    if (id === null) return;
    const until = Date.now() + ASK_FOR_MS;
    let over = false;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      // One that isn't answered is asked again.
      const key = document.hidden ? null : await latest.current.read(id).catch(() => null);
      if (over) return;
      if (key?.first_call) latest.current.onUsed(key);
      if (!settled(key?.first_call ?? null) && Date.now() < until) timer = setTimeout(() => void ask(), ASK_EVERY_MS);
    };
    timer = setTimeout(() => void ask(), ASK_EVERY_MS);
    return () => {
      over = true;
      clearTimeout(timer);
    };
  }, [id]);
}

/** Why it didn't run, without what follows: that tells whatever sent the call what to do next, and it has read it. */
const reason = (refused: string): string => /^.*?[.!?](?=\s|$)/.exec(refused)?.[0] ?? refused;

/** What came of it: what ran and what it cost, or why nothing did. */
function useSaid(shared: boolean): (call: FirstCall) => string {
  const { amount, ownerPays } = useMoney();
  // A shared key has a budget at the network's price, in dollars, so credits beside it would be another sum.
  const costs = !shared || ownerPays;
  return ({ app, credits_charged: credits, refused }) => (refused !== null ? reason(refused) : app === null ? "Nothing was charged" : credits === null || !costs ? offeringLabel(app) : `${offeringLabel(app)} · ${amount(credits).replace(" ", "\u00a0")}`);
}

interface FirstCallProps {
  call: FirstCall | null;
  /** The key has a budget of its own, and not its maker's credits. */
  shared?: boolean;
}

/** Under a key that was just copied: that it was used, or that it is being waited for by someone about to. */
export function FirstCallPill({ call, shared = false }: FirstCallProps) {
  const said = useSaid(shared);
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.42, ease: EASE_OUT_EXPO }} className="flex min-w-0 flex-col items-center gap-1.5">
      <StatusPill tone={!call ? "waiting" : call.refused ? "stopped" : "done"}>{!call ? "Waiting for your first call" : call.refused ? "Your call arrived, but didn’t run" : "Your first call worked"}</StatusPill>
      {/* It keeps its place, so that the line above doesn't move when there is something to say. */}
      <p className="line-clamp-3 min-h-5 max-w-[40ch] text-center text-[13px] text-muted-foreground">{call ? <motion.span key={said(call)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.36, delay: 0.12 }}>{said(call)}</motion.span> : null}</p>
    </motion.div>
  );
}

/** The same on the list, for someone who closed the card first. */
export function FirstCallLine({ call, shared = false }: FirstCallProps) {
  const said = useSaid(shared);
  const Mark = !call ? LoaderCircle : call.refused ? TriangleAlert : Check;
  return (
    <span role="status" className="mt-1 flex items-start gap-1.5 text-muted-foreground">
      <Mark aria-hidden className={cn("mt-[3px] size-3.5 shrink-0", !call ? "motion-safe:animate-spin" : call.refused ? "text-caution" : "text-brand")} />
      <span>{!call ? "Waiting for its first call" : call.refused ? `Didn’t run: ${said(call)}` : call.app === null ? "First call worked" : said(call)}</span>
    </span>
  );
}
