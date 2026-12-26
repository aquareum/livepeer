"use client";

import { Check, LoaderCircle, TriangleAlert } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { cn } from "../lib/cn";
import { EASE_OUT_EXPO } from "../lib/motion";

export interface StatusPillProps {
  /** A few words. When they change, only they move. */
  children: string;
  tone?: "waiting" | "stopped" | "done";
}

/** Where something that takes a while has got to. Green is for when it is done, and nothing else. */
export function StatusPill({ children, tone = "waiting" }: StatusPillProps) {
  return (
    <p role="status" className={cn("inline-flex h-[34px] items-center gap-2 whitespace-nowrap rounded-full pl-3 pr-3.5 text-[13px] font-medium transition-colors duration-500", tone === "done" ? "bg-brand-fill/15 text-brand" : "bg-muted")}>
      {tone === "waiting" ? <LoaderCircle aria-hidden className="size-4 shrink-0 text-muted-foreground motion-safe:animate-spin" />
        : tone === "stopped" ? <TriangleAlert aria-hidden className="size-4 shrink-0 text-caution" />
        : <span aria-hidden className="flex size-4 shrink-0 items-center justify-center rounded-full bg-brand-fill text-card"><Check className="size-2.5" strokeWidth={3.5} /></span>}
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={children} initial={{ opacity: 0, y: 6, filter: "blur(3px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0 }} transition={{ duration: 0.36, ease: EASE_OUT_EXPO }}>{children}</motion.span>
      </AnimatePresence>
    </p>
  );
}
