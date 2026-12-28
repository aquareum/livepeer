"use client";

import { EASE_OUT_EXPO, cn } from "@livepeer/ui";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import type { ReactNode } from "react";

const LINES = { title: "Direct anything.", under: "Describe a scene and watch it play out. Then edit it, restyle it, or take it live." };

/** The middle of Home: what the place is for, over what someone asks with. */
export function HomeWords({ lines = LINES, quiet = false, children }: { lines?: { title: string; under: string }; /** Steps back while the box below asks something. */ quiet?: boolean; children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <section className="relative mx-auto flex w-full max-w-[800px] flex-1 flex-col items-center justify-center px-4 pb-[14vh] pt-10 md:px-6">
        <div className={cn("grid justify-items-center transition-opacity duration-500", quiet && "opacity-[0.12] max-md:[@media(max-height:720px)]:hidden")}>
          <AnimatePresence initial={false}>
            <motion.div key={lines.title} initial={{ opacity: 0, y: 12, filter: "blur(5px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -12, filter: "blur(5px)" }} transition={{ duration: 0.5, ease: EASE_OUT_EXPO }} className="col-start-1 row-start-1 flex flex-col items-center">
              <h1 className="text-balance text-center text-[32px] font-semibold leading-[1.1] tracking-[-0.02em] text-foreground md:text-display">{lines.title}</h1>
              <p className="mt-3 max-w-[460px] text-balance text-center text-lead text-muted-foreground">{lines.under}</p>
            </motion.div>
          </AnimatePresence>
        </div>
        {children}
      </section>
    </MotionConfig>
  );
}
