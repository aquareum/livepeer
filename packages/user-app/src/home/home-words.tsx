"use client";

import { EASE_OUT_EXPO, cn } from "@livepeer/ui";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import type { ReactNode } from "react";

import { useHouseBrand } from "../creature/creature";
import { useOverFootage } from "./home-backdrop";

const LINES = { title: "Direct anything.", under: "Describe a scene and watch it play out. Then edit it, restyle it, or take it live." };

/** Livepeer's own opening line is drawn in squares, as its logo is. Under an owner's name it is set like any heading. */
export const OPENING_LINE = {
  house: "font-pixel font-medium tracking-[-0.045em]",
  plain: "font-semibold tracking-[-0.02em]",
};

/** The middle of Home: what the place is for, over what someone asks with. */
export function HomeWords({ lines = LINES, children }: { lines?: { title: string; under: string }; children: ReactNode }) {
  const house = useHouseBrand();
  const bright = useOverFootage();
  const short = lines === LINES;
  return (
    <MotionConfig reducedMotion="user">
      <section className="relative mx-auto flex w-full max-w-[768px] flex-1 flex-col items-center justify-center px-4 pb-[14dvh] pt-10 md:px-6">
        <div className="grid justify-items-center">
          <AnimatePresence initial={false}>
            <motion.div key={lines.title} initial={{ opacity: 0, y: 12, filter: "blur(5px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -12, filter: "blur(5px)" }} transition={{ duration: 0.5, ease: EASE_OUT_EXPO }} className="col-start-1 row-start-1 flex flex-col items-center">
              <h1 className={cn("text-balance text-center text-foreground", house ? cn(OPENING_LINE.house, short ? "text-[44px] leading-[1.02] md:text-[58px]" : "text-[34px] leading-[1.06] md:text-[44px]") : cn(OPENING_LINE.plain, "text-[32px] leading-[1.1] md:text-display"))}>{lines.title}</h1>
              <p className={cn("mt-3.5 max-w-[500px] text-balance text-center text-[17px] leading-[1.5] md:text-[18px]", bright ? "text-foreground/85" : "text-muted-foreground")}>{lines.under}</p>
            </motion.div>
          </AnimatePresence>
        </div>
        {children}
      </section>
    </MotionConfig>
  );
}
