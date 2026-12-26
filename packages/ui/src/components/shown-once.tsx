"use client";

import { Check, Copy } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import { cn } from "../lib/cn";
import { EASE_OUT_EXPO } from "../lib/motion";
import { useCopied } from "../lib/use-copied";
import { Button } from "./button";

/** How long "Copied" is said before what was copied is put away. */
const SETTLES_AFTER_MS = 1300;

export interface ShownOnce {
  copied: boolean;
  copy: () => void;
  /** It was copied some other way, such as inside a call. */
  keep: () => void;
  /** It was copied a moment ago, so there is nothing left to do. */
  settled: boolean;
  /** Someone tried to close without copying, and has been told what that costs. */
  warned: boolean;
  /** Whether it may close now. The first time it wasn't copied, it may not. */
  mayClose: () => boolean;
}

/** Something that can be copied now and never seen again, such as a key or an invitation's link. Null until it is made. */
export function useShownOnce(value: string | null): ShownOnce {
  const { copied, copy } = useCopied(value ?? "");
  const [kept, setKept] = useState(false);
  const [settled, setSettled] = useState(false);
  const [warned, setWarned] = useState(false);
  const keep = useCallback(() => setKept(true), []);
  useEffect(() => {
    if (copied) keep();
  }, [copied, keep]);
  useEffect(() => {
    if (!kept) return;
    const timer = setTimeout(() => setSettled(true), SETTLES_AFTER_MS);
    return () => clearTimeout(timer);
  }, [kept]);
  return {
    copied, copy, keep, settled, warned: warned && !kept,
    mayClose: () => {
      if (value === null || kept || warned) return true;
      setWarned(true);
      return false;
    },
  };
}

export interface HandOverProps {
  once: ShownOnce;
  title: string;
  /** What to copy, as it is shown. */
  children: ReactNode;
  /** What is said under it, before and after it is copied. */
  says: ReactNode;
  after: ReactNode;
  /** What closing without copying costs. */
  loses: string;
  /** What the button copies: "Copy key". */
  copyLabel: string;
  onDone: () => void;
  /** Another way to copy it, over the button and under it. */
  above?: ReactNode;
  below?: ReactNode;
}

export const MAKING_TITLE = "text-[24px] font-semibold leading-9 tracking-[-0.022em] outline-none";

/** The half of a `MakingCard` that hands over what was made. One button copies it, and then closes. */
export function HandOver({ once, title, children, says, after, loses, copyLabel, onDone, above, below }: HandOverProps) {
  return (
    <motion.div initial={{ opacity: 0, y: 8, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.42, ease: EASE_OUT_EXPO }}>
      <h2 tabIndex={-1} ref={focused} className={cn(MAKING_TITLE, "[overflow-wrap:anywhere] md:pr-10")}>{title}</h2>
      <p className="mt-4 rounded-media border border-hairline bg-muted px-4 py-3.5 font-mono text-[14px] leading-5 [overflow-wrap:anywhere]">{children}</p>
      <motion.p role="status" animate={once.warned ? { x: [0, -5, 4, 0] } : { x: 0 }} transition={{ duration: 0.28 }} className={cn("mt-3 text-[13px]", once.warned ? "text-foreground" : "text-muted-foreground")}>
        {once.settled ? after : once.warned ? loses : says}
      </motion.p>
      {above}
      <Button size="lg" variant="primary" className="mt-5 w-full" onClick={once.settled ? onDone : once.copy}>{once.settled ? "Done" : once.copied ? <><Check />Copied</> : <><Copy />{copyLabel}</>}</Button>
      {below}
    </motion.div>
  );
}

/** What was pressed to get here is gone, so the focus goes to the heading that took its place. */
const focused = (heading: HTMLElement | null) => heading?.focus({ preventScroll: true });
