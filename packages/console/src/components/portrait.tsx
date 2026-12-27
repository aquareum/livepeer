"use client";

import { EASE_OUT_EXPO, cn } from "@livepeer/ui";
import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

const ROUND = 2 * Math.PI * 18;
const DASH = ROUND / 24;
/** Lets the page settle before anything on it moves. */
const AFTER = 0.45;
const CLOSES = 0.62;
const THERE = AFTER + CLOSES;

/** A place for someone who isn't here yet: the outline of a portrait. */
export function EmptyPortrait({ className }: { className?: string }) {
  return (
    <svg aria-hidden data-portrait viewBox="0 0 40 40" className={cn("block", className)}>
      <circle cx="20" cy="20" r="18" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeDasharray={`${DASH} ${DASH}`} />
    </svg>
  );
}

/** Someone taking the place that was kept for them: its outline closes, and it is them. Green once, since it worked. */
export function ArrivingPortrait({ initials }: { initials: string }) {
  const still = useReducedMotion() ?? false;
  if (still) return <span aria-hidden className={PORTRAIT}>{initials}</span>;
  return (
    <span aria-hidden className="relative flex size-9 shrink-0 items-center justify-center text-[12px] font-medium text-foreground">
      <motion.svg viewBox="0 0 40 40" initial={{ rotate: -90, opacity: 1 }} animate={{ rotate: 30, opacity: 0 }} transition={{ rotate: { delay: AFTER, duration: CLOSES, ease: [0.5, 0, 0.2, 1] }, opacity: { delay: THERE, duration: 0.2 } }} className="absolute inset-0">
        <motion.circle cx="20" cy="20" r="18" fill="none" stroke="currentColor" strokeWidth="1.75" initial={{ strokeDasharray: `${DASH} ${DASH}` }} animate={{ strokeDasharray: `${DASH * 2} 0` }} transition={{ delay: AFTER, duration: CLOSES, ease: [0.5, 0, 0.2, 1] }} />
      </motion.svg>
      <motion.span initial={{ scale: 1, opacity: 0 }} animate={{ scale: 1.9, opacity: [0, 0.9, 0] }} transition={{ delay: THERE, duration: 0.9, times: [0, 0.05, 1], ease: EASE_OUT_EXPO }} className="absolute inset-0 rounded-full ring-2 ring-brand-fill" />
      <motion.span initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: [0.8, 1.12, 1], opacity: 1 }} transition={{ delay: THERE, duration: 0.5, ease: "easeOut", opacity: { delay: THERE, duration: 0.12 } }} className={cn(PORTRAIT, "absolute inset-0")}>{initials}</motion.span>
    </span>
  );
}

const PORTRAIT = "flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-[12px] font-medium text-foreground";

/** What is said of them, after their name. */
export function ArrivingDetail({ children }: { children: ReactNode }) {
  const still = useReducedMotion() ?? false;
  return <motion.span initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: THERE + 0.2, duration: 0.4 }} className="block truncate">{children}</motion.span>;
}

/** Their name, a letter at a time, once they are there. */
export function ArrivingName({ children: name }: { children: string }) {
  const still = useReducedMotion() ?? false;
  if (still) return name;
  return (
    <>
      <span className="sr-only">{name}</span>
      <span aria-hidden className="whitespace-pre">
        {[...name].map((letter, n) => (
          <motion.span key={n} initial={{ opacity: 0, y: "40%", filter: "blur(3px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ delay: THERE + n * 0.022, duration: 0.38, ease: EASE_OUT_EXPO }} className="inline-block whitespace-pre">{letter}</motion.span>
        ))}
      </span>
    </>
  );
}
