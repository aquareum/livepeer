"use client";

import { EASE_OUT_EXPO } from "@livepeer/ui";
import { motion } from "motion/react";

import type { Shape } from "./mediums";

const SIZE: Record<Shape, { width: number; height: number }> = { "16:9": { width: 17, height: 10 }, "9:16": { width: 10, height: 17 }, "1:1": { width: 13, height: 13 } };

/** A small outline of a shape, which turns into the next one. */
export function ShapeMark({ shape }: { shape: Shape }) {
  return <motion.span aria-hidden initial={false} animate={SIZE[shape]} transition={{ duration: 0.36, ease: EASE_OUT_EXPO }} className="block rounded-[3px] border-[1.75px] border-current" />;
}
