"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

import { KeyMark } from "./key-mark";
import { CUT_MS, cutsOf, progressOf, toothAt } from "./key-shape";

/** Milliseconds since a new key began to be cut, until it is done, and 0 before it is made. Done at once for someone who asked for less motion. */
export function useCutting(made: boolean): number {
  const still = useReducedMotion() ?? false;
  const [ms, setMs] = useState(0);
  useEffect(() => {
    if (still || !made) return;
    const started = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      setMs(Math.min(CUT_MS, Math.max(0, now - started)));
      if (now - started < CUT_MS) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [still, made]);
  return still && made ? CUT_MS : ms;
}

/** The metal one cut takes away. */
function Shavings({ tooth }: { tooth: number }) {
  const { x, y } = toothAt(tooth);
  return [0, 1, 2, 3].map((n) => {
    const aside = (n - 1.5) * 9 + ((tooth % 3) - 1) * 3;
    return (
      <motion.span
        key={n}
        initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
        animate={{ x: [0, aside * 0.6, aside], y: [0, 6 + n * 2, 26 + n * 5], rotate: [0, 80, 200], opacity: [1, 1, 0] }}
        transition={{ duration: 0.42 + n * 0.04, ease: "easeIn" }}
        style={{ left: `${(x / 208) * 100}%`, top: `${(y / 88) * 100}%`, width: 2 + (n % 2) }}
        className="absolute h-0.5 rounded-px bg-[#2c2c31] dark:bg-[#c4c4cb]"
      />
    );
  });
}

/** A blank being cut into the key that was just made. */
export function KeyCutting({ prefix, name, ms, turned = false }: { prefix: string; name: string; ms: number; /** It opened something, so it turns once, as in a lock. */ turned?: boolean }) {
  const progress = progressOf(ms);
  const cuts = cutsOf(prefix).map((depth, tooth) => depth * (1 - (1 - (progress[tooth] ?? 0)) ** 3));
  const cutting = progress.findIndex((at) => at > 0.35 && at < 1);
  const done = ms >= CUT_MS;
  return (
    <motion.span animate={done ? { filter: ["brightness(1)", "brightness(1.28)", "brightness(1)"] } : {}} transition={{ duration: 0.7 }} className="relative block">
      {/* It gives a little under each cut. */}
      <motion.span className="block" initial={false} animate={{ rotateX: turned ? 360 : 0 }} transformTemplate={({ rotateX }) => `perspective(700px) rotateX(${rotateX})`} transition={{ duration: 0.9, ease: [0.3, 0, 0.1, 1] }}><span className="block" style={{ transform: cutting < 0 ? "none" : `translateY(${Math.sin((progress[cutting] ?? 0) * Math.PI) * 1.5}px)` }}><KeyMark cuts={cuts} name={name} className="w-full" /></span></motion.span>
      {done ? null : progress.map((at, tooth) => (at > 0.35 ? <Shavings key={tooth} tooth={tooth} /> : null))}
    </motion.span>
  );
}
