"use client";

import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { cn } from "../lib/cn";
import { DURATION, EASE_OUT_EXPO } from "../lib/motion";

/** How the surface changes shape. What is on it arrives inside that. */
const GROW = { duration: 0.52, ease: EASE_OUT_EXPO } as const;

const PART = {
  before: { opacity: 0, y: 8, filter: "blur(4px)" },
  here: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.42, ease: EASE_OUT_EXPO } },
} as const;

/** One thing on a growing surface. They arrive one after another, in the order they are read. */
export function SurfacePart({ className, children }: { className?: string; children: ReactNode }) {
  return <motion.div variants={PART} className={className}>{children}</motion.div>;
}

/** Something that stays while the steps change around it, and moves to its next place. The same `name` is the same thing. */
export function Travels({ name, resizes = false, className, children }: { name: string; /** Whether it is drawn at another size on the way. Leave it off for words, which would be stretched. */ resizes?: boolean; className?: string; children: ReactNode }) {
  return <motion.div layoutId={name} layoutCrossfade={false} layout={resizes ? true : "position"} transition={GROW} className={className}>{children}</motion.div>;
}

/** The ground a flow stands on: a well, with one raised sheet in it. */
export function RaisedSurface({ className, style, children }: { className?: string | undefined; style?: CSSProperties | undefined; children: ReactNode }) {
  return (
    <div style={style} className={cn("mx-auto w-full max-w-[468px] rounded-sheet bg-muted p-1.5", className)}>
      <div className="relative overflow-hidden rounded-[22px] border border-hairline bg-card shadow-(--surface-lifted-depth)">{children}</div>
    </div>
  );
}

/**
 * One surface for a flow of steps. It grows and shrinks to fit the step it is on, so that a flow reads as one thing
 * changing and not as pages replacing each other. What leaves goes faster than what comes.
 */
export function GrowingSurface({ step, className, style, children }: { step: string; className?: string; style?: CSSProperties; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | "auto">("auto");
  useLayoutEffect(() => {
    const element = inner.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <MotionConfig reducedMotion="user">
      <RaisedSurface className={className} style={style}>
        <motion.div initial={false} animate={{ height }} transition={GROW}>
          <div ref={inner} className="relative">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={step}
                initial="before"
                animate="here"
                exit={{ opacity: 0, filter: "blur(3px)", transition: { duration: DURATION.exit } }}
                variants={{ here: { transition: { delayChildren: 0.06, staggerChildren: 0.035 } } }}
                className="w-full"
              >
                {children}
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.div>
      </RaisedSurface>
    </MotionConfig>
  );
}
