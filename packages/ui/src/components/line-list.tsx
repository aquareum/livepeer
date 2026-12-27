"use client";

import { AnimatePresence, motion } from "motion/react";
import type { ComponentType, ReactNode } from "react";

import { cn } from "../lib/cn";
import { DURATION, EASE_OUT_EXPO } from "../lib/motion";

/** A few things of someone's own, a line each, with what can be done to it at its end. A line added or taken away makes and gives up its room. */
export function LineList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul aria-label={label} className="overflow-hidden rounded-card border border-hairline bg-card">
      <AnimatePresence initial={false}>{children}</AnimatePresence>
    </ul>
  );
}

export interface LineProps {
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  title: string;
  detail: ReactNode;
  /** Something about it has just changed for the better. Green says so until the page is left. */
  fresh?: boolean;
  children?: ReactNode;
}

/** One line. Its words change in place when what it is about does. */
export function Line({ icon: Icon, title, detail, fresh = false, children }: LineProps) {
  return (
    <motion.li
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0, transition: { duration: 0.22, ease: EASE_OUT_EXPO } }}
      transition={{ duration: 0.36, ease: EASE_OUT_EXPO }}
      className="overflow-hidden border-hairline not-first:border-t"
    >
      <div className="flex min-h-[60px] items-center gap-4 px-4 py-2.5">
        <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.p key={title} initial={{ opacity: 0, y: 6, filter: "blur(3px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, transition: { duration: DURATION.exit } }} transition={{ duration: 0.36, ease: EASE_OUT_EXPO }} className="truncate text-body font-medium">
              {title}
            </motion.p>
          </AnimatePresence>
          <p className={cn("text-pretty text-caption transition-colors duration-500", fresh ? "text-brand" : "text-muted-foreground")}>{detail}</p>
        </div>
        {children ? <div className="-mr-1.5 flex shrink-0 items-center gap-0.5">{children}</div> : null}
      </div>
    </motion.li>
  );
}
