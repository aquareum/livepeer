"use client";

import { Check, LoaderCircle, TriangleAlert } from "lucide-react";
import { EASE_OUT_EXPO, StatusPill, cn } from "@livepeer/ui";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";

/** The first thing a new key was used for. `refused` is why it didn't run, in the instance's words. */
export interface FirstCall {
  model: string;
  price: string;
  refused?: string;
}

/** PROTOTYPE: the call is announced by the page that draws it. The real one asks the instance. */
export function useFirstCall(): FirstCall | null {
  const [call, setCall] = useState<FirstCall | null>(null);
  useEffect(() => {
    const heard = (event: Event) => setCall((event as CustomEvent<FirstCall | null>).detail);
    window.addEventListener("first-call", heard);
    return () => window.removeEventListener("first-call", heard);
  }, []);
  return call;
}

const said = ({ model, price, refused }: FirstCall) => refused ?? `${model} · ${price}`;

/** Under a key that was just copied: whether anything has called with it yet. */
export function FirstCallPill({ call }: { call: FirstCall | null }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.42, ease: EASE_OUT_EXPO }} className="flex flex-col items-center gap-1.5">
      <StatusPill tone={!call ? "waiting" : call.refused ? "stopped" : "done"}>{!call ? "Waiting for your first call" : call.refused ? "Your call arrived, but didn’t run" : "Your first call worked"}</StatusPill>
      <p className="h-5 text-center text-[13px] text-muted-foreground">
        <AnimatePresence>{call ? <motion.span key="said" className="block" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.36, delay: 0.12, ease: EASE_OUT_EXPO }}>{said(call)}</motion.span> : null}</AnimatePresence>
      </p>
    </motion.div>
  );
}

/** The same on the list, for someone who closed the card first. */
export function FirstCallLine({ call }: { call: FirstCall | null }) {
  const Mark = !call ? LoaderCircle : call.refused ? TriangleAlert : Check;
  return (
    <span role="status" className="mt-1 flex items-center gap-1.5 text-muted-foreground">
      <Mark aria-hidden className={cn("size-3.5 shrink-0", !call ? "motion-safe:animate-spin" : call.refused ? "text-caution" : "text-brand")} />
      <span>{!call ? "Waiting for its first call" : call.refused ? `Didn’t run: ${said(call)}` : `Worked: ${said(call)}`}</span>
    </span>
  );
}
