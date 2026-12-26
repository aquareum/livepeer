"use client";

import { AnimatePresence, motion, MotionConfig } from "motion/react";
import type { ReactNode } from "react";

import { EASE_OUT_EXPO } from "../lib/motion";

const ROOM = { duration: 0.52, ease: EASE_OUT_EXPO } as const;

export interface MakesRoomProps {
  /** What opens, where the list is and not over it. Null while there is nothing. */
  surface: ReactNode | null;
  /** The list it adds to. It moves down for it, and back. */
  children: ReactNode;
}

/** A list that makes room above it for something new. With `lift`, what was made then goes to its own row. */
export function MakesRoom({ surface, children }: MakesRoomProps) {
  const open = surface !== null;
  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence initial={false} mode="popLayout">
        {open ? (
          <motion.div
            key="surface"
            initial={{ opacity: 0, scale: 0.96, y: -10, filter: "blur(5px)" }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.97, y: -8, filter: "blur(4px)", transition: { duration: 0.18 } }}
            transition={ROOM}
            className="pb-8"
          >
            {surface}
          </motion.div>
        ) : null}
      </AnimatePresence>
      <motion.div layout="position" layoutDependency={open} transition={ROOM}>{children}</motion.div>
    </MotionConfig>
  );
}
