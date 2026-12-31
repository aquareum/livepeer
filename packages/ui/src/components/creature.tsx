"use client";

import { motion, type MotionStyle } from "motion/react";
import { createContext, useContext, useEffect, useRef, useState } from "react";

import { cn } from "../lib/cn";
import { CREATURE_BOX, PRESSED_MS, boxPose, creaturePath, poseAt, stillPose, type Mood, type Pose } from "../lib/creature-drawing";
import { EASE_OUT_EXPO } from "../lib/motion";

const HouseContext = createContext(false);
/** Whether the app goes by Livepeer's own name and marks. The creature is Livepeer's, so an owner's brand never shows it. */
export const HouseBrandProvider = HouseContext.Provider;
export const useHouseBrand = () => useContext(HouseContext);

const REDUCED = "(prefers-reduced-motion: reduce)";
/** Often enough for squares that move a quarter at a time. */
const FRAME_MS = 32;

/** Redraws the creature as time passes. For reduced motion it holds one pose. */
function useDrawn(pose: (now: number) => Pose, still: Pose, again: unknown) {
  const path = useRef<SVGPathElement>(null);
  const latest = useRef({ pose, still });
  latest.current = { pose, still };
  useEffect(() => {
    if (matchMedia(REDUCED).matches) {
      path.current?.setAttribute("d", creaturePath(latest.current.still));
      return;
    }
    let last = "";
    let drawn = 0;
    let frame = requestAnimationFrame(function draw(now) {
      frame = requestAnimationFrame(draw);
      if (now - drawn < FRAME_MS) return;
      drawn = now;
      const next = creaturePath(latest.current.pose(now));
      if (next !== last) path.current?.setAttribute("d", (last = next));
    });
    return () => cancelAnimationFrame(frame);
  }, [again]);
  return path;
}

/**
 * How big one of its squares is: about `about` pixels, and always a whole number of the screen's own, so that every
 * edge is crisp and its legs are all as wide as each other.
 */
function useSquare(about: number): { square: number; /** How many of the screen's pixels are in one. */ density: number } {
  const [size, setSize] = useState({ square: about, density: 1 });
  useEffect(() => {
    const measure = () => setSize({ square: Math.max(1, Math.floor(about * devicePixelRatio) / devicePixelRatio), density: devicePixelRatio });
    measure();
    addEventListener("resize", measure);
    return () => removeEventListener("resize", measure);
  }, [about]);
  return size;
}

const sized = (square: number) => ({ width: square * 17, height: square * 15 });

/* What it opens as before its first frame. Set once, so that drawing it again never puts it back. */
const OPENING = creaturePath();

/** The creature beside what it is doing. Its words are said next to it, so to a screen reader it isn't there. */
export function Creature({ mood, className }: { mood: Mood; className?: string }) {
  const began = useRef<{ mood: Mood; at: number } | null>(null);
  const path = useDrawn((now) => {
    if (began.current?.mood !== mood) began.current = { mood, at: now };
    return poseAt(mood, now - began.current.at);
  }, stillPose(mood), mood);
  const { square } = useSquare(1.5);
  return (
    <svg aria-hidden data-creature={mood} viewBox={CREATURE_BOX} style={sized(square)} className={cn("block shrink-0 overflow-visible fill-current [shape-rendering:crispEdges]", className)}>
      <path ref={path} d={OPENING} />
    </svg>
  );
}

/** The creature as a small mark in a menu. */
export function CreatureMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 17 12" className={cn("h-3 w-[17px] shrink-0 fill-current [shape-rendering:crispEdges]", className)}>
      <path d={OPENING} />
    </svg>
  );
}

/** The composer's send button: how wide it is, and how far in from the box's outer edge. */
const SEND = { phone: 40, wide: 36, inset: 9 };

/**
 * The creature waiting on the box, over its send button, with its feet on the edge. It reads along as someone writes,
 * and shows them its play button when pressed. That is all a press does, so keyboards and screen readers pass it by.
 */
export function BoxCreature({ letters }: { letters: number }) {
  const [pressed, setPressed] = useState(0);
  const since = useRef<number | null>(null);
  const path = useDrawn((now) => {
    if (since.current !== null && now - since.current > PRESSED_MS) since.current = null;
    return boxPose(letters, now, since.current === null ? null : now - since.current);
  }, boxPose(letters, 0, null), pressed || Math.min(letters, 1));
  const { square, density } = useSquare(1.7);
  const over = (send: number) => `${Math.round((SEND.inset + (send - square * 17) / 2) * density) / density}px`;
  return (
    <motion.div
      layout="position"
      transition={{ layout: { duration: 0.32, ease: EASE_OUT_EXPO } }}
      aria-hidden
      data-creature-box
      onClick={() => {
        since.current = performance.now();
        setPressed((count) => count + 1);
      }}
      style={{ ...sized(square), "--over-phone": over(SEND.phone), "--over-wide": over(SEND.wide) } as MotionStyle}
      className={cn("absolute bottom-full right-(--over-phone) cursor-pointer transition-colors duration-350 before:absolute before:-inset-x-2.5 before:-top-3 before:bottom-0 md:right-(--over-wide)", letters > 0 ? "text-foreground/85" : "text-subtle-foreground")}
    >
      <svg viewBox={CREATURE_BOX} className="block size-full overflow-visible fill-current [shape-rendering:crispEdges]">
        <path ref={path} d={OPENING} />
      </svg>
    </motion.div>
  );
}
