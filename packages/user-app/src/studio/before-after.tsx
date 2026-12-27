"use client";

import { cn } from "@livepeer/ui";
import { animate, motion, useMotionValue, useMotionValueEvent, useReducedMotion, useTransform } from "motion/react";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import type { Footage } from "../media/film";
import { MockArtwork } from "../media/mock-artwork";

const STEP = 5;
/** The new one is uncovered from one side to the other, looked at, then set beside the old. */
const SWEEP = { duration: 1.5, ease: [0.5, 0, 0.12, 1] } as const;
const SETTLE = { duration: 0.8, delay: 0.7, ease: [0.5, 0, 0.12, 1] } as const;

function Side({ footage: { image, video, artwork }, says, onPlaying }: { footage: Footage; says: string; onPlaying?: (video: HTMLVideoElement) => void }) {
  const still = useReducedMotion() ?? false;
  if (video) return <video src={video} autoPlay={!still} muted loop playsInline onTimeUpdate={(event) => onPlaying?.(event.currentTarget)} aria-label={says || undefined} className="size-full object-contain" />;
  // eslint-disable-next-line @next/next/no-img-element -- the instance's own file, at the size it was made
  return image ? <img src={image} alt={says} draggable={false} className="size-full object-contain" /> : <MockArtwork artwork={artwork} still={still} />;
}

const WORD = "pointer-events-none absolute bottom-2.5 rounded-full bg-black/50 px-2.5 py-1 text-[12px] font-medium leading-4 text-white backdrop-blur-md";

/** A shot and what it was changed from, in one frame, with a line between them to drag. */
export function BeforeAfter({ before, after, says, settled }: { before: Footage; after: Footage; /** What the new one shows, in words. */ says: string; /** It has been seen before, so it opens at half. */ settled: boolean }) {
  const calm = useReducedMotion() ?? false;
  const box = useRef<HTMLDivElement>(null);
  const old = useRef<HTMLDivElement>(null);
  const line = useMotionValue(settled || calm ? 50 : 100);
  const [said, setSaid] = useState(50);
  const left = useTransform(line, (at) => `${at}%`);
  const cut = useTransform(line, (at) => `inset(0 ${100 - at}% 0 0)`);
  // Each word goes as the line reaches it.
  const beforeWord = useTransform(line, [12, 26], [0, 1]);
  const afterWord = useTransform(line, [74, 88], [1, 0]);
  useMotionValueEvent(line, "change", (at) => setSaid(Math.round(at)));

  const moving = useRef<{ stop: () => void } | null>(null);
  useEffect(() => {
    if (settled || calm) return;
    let gone = false;
    const sweep = animate(line, 0, SWEEP);
    moving.current = sweep;
    void sweep.then(() => {
      if (!gone && moving.current === sweep) moving.current = animate(line, 50, SETTLE);
    });
    return () => {
      gone = true;
      moving.current?.stop();
    };
  }, [settled, calm, line]);

  const put = useCallback((at: number) => {
    moving.current?.stop();
    moving.current = null;
    line.set(Math.min(100, Math.max(0, at)));
  }, [line]);
  const follow = (event: PointerEvent) => {
    const at = box.current?.getBoundingClientRect();
    if (at && at.width > 0) put(((event.clientX - at.left) / at.width) * 100);
  };
  const press = (event: KeyboardEvent) => {
    const to = { ArrowLeft: line.get() - STEP, ArrowDown: line.get() - STEP, ArrowRight: line.get() + STEP, ArrowUp: line.get() + STEP, Home: 0, End: 100 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    put(to);
  };
  // Two videos of the same shot are only worth comparing at the same moment.
  const together = (playing: HTMLVideoElement) => {
    const other = old.current?.querySelector("video");
    if (other && Math.abs(other.currentTime - playing.currentTime) > 0.15 && playing.currentTime < other.duration) other.currentTime = playing.currentTime;
  };

  return (
    <div
      ref={box}
      data-made
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        follow(event);
      }}
      onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && follow(event)}
      className="absolute -inset-px cursor-ew-resize touch-pan-y select-none"
    >
      <div className="absolute inset-0"><Side footage={after} says={says} onPlaying={together} /></div>
      <motion.div ref={old} aria-hidden style={{ clipPath: cut }} className="absolute inset-0 bg-muted"><Side footage={before} says="" /></motion.div>
      <motion.span aria-hidden style={{ opacity: beforeWord }} className={cn(WORD, "left-2.5")}>Before</motion.span>
      <motion.span aria-hidden style={{ opacity: afterWord }} className={cn(WORD, "right-2.5")}>After</motion.span>
      <motion.div style={{ left }} className="pointer-events-none absolute inset-y-0 w-0">
        <span aria-hidden className="absolute inset-y-0 -left-px w-0.5 bg-white shadow-[0_0_10px_rgb(0_0_0/0.35)]" />
        <span
          role="slider"
          tabIndex={0}
          aria-label="Before and after"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={said}
          aria-valuetext={said === 0 ? "All after" : said === 100 ? "All before" : `${said}% before`}
          onKeyDown={press}
          className="pointer-events-auto absolute left-0 top-1/2 flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-black shadow-[0_2px_14px_rgb(0_0_0/0.35)] outline-none focus-visible:ring-4 focus-visible:ring-white/50"
        >
          <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 7-5 5 5 5M15 7l5 5-5 5" /></svg>
        </span>
      </motion.div>
    </div>
  );
}
