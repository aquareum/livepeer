"use client";

import { EASE_OUT_EXPO } from "@livepeer/ui";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";

import { PAYMENTS_AMOUNT } from "./carries-across";
import { usd } from "./format";

/** How long the mark takes to reach the balance, and the balance to count up, in seconds. */
const FALLS_S = 0.72;
const COUNTS_S = 1.05;

/**
 * The first money, landing: what was sent falls into the balance, and that is what makes it count. It is seen once in an
 * instance's life, so it is given a moment. Asked for less motion, the balance is simply there.
 */
export function MoneyArrives({ amount, mark, onCounted }: { amount: number; /** What was sent, drawn where the step before left it. */ mark: ReactNode; onCounted: () => void }) {
  const still = useReducedMotion() === true;
  const [part, setPart] = useState(0);
  useEffect(() => {
    if (still) {
      onCounted();
      return;
    }
    let frame = 0;
    const began = performance.now() + FALLS_S * 1000;
    let told = false;
    const count = (now: number) => {
      const done = Math.min(1, Math.max(0, (now - began) / (COUNTS_S * 1000)));
      setPart(1 - (1 - done) ** 4);
      if (done > 0.6 && !told) {
        told = true;
        onCounted();
      }
      if (done < 1) frame = requestAnimationFrame(count);
    };
    frame = requestAnimationFrame(count);
    return () => cancelAnimationFrame(frame);
  }, [still, onCounted]);
  const here = still ? 1 : part;
  return (
    <div className="relative pt-7">
      {still ? null : (
        <motion.div
          aria-hidden
          initial={{ y: 0, scale: 1, opacity: 1 }}
          animate={{ y: [0, -52, -24, -20], scale: [1, 1.06, 0.6, 0.3], opacity: [1, 1, 1, 0] }}
          transition={{ duration: FALLS_S + 0.05, times: [0, 0.5, 0.93, 1], ease: [[0.3, 0, 0.2, 1], [0.6, 0, 1, 0.7], "linear"] }}
          className="pointer-events-none absolute left-1/2 top-[50px] z-10 -ml-14 size-28"
        >
          {mark}
        </motion.div>
      )}
      <motion.p initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.38 }} className="text-[13px] leading-5 text-muted-foreground">Left to spend</motion.p>
      <motion.div initial={still ? false : { opacity: 0, filter: "blur(4px)" }} animate={{ opacity: 1, filter: "blur(0px)" }} transition={{ delay: 0.48, duration: 0.38, ease: EASE_OUT_EXPO }} className="relative mt-1">
        {still ? null : (
          <motion.span
            aria-hidden
            initial={{ opacity: 0, scale: 0.4 }}
            animate={{ opacity: [0, 1, 0], scale: [0.4, 1.1, 2.1] }}
            transition={{ delay: FALLS_S, duration: 1.1, times: [0, 0.25, 1], ease: "easeOut" }}
            className="pointer-events-none absolute left-1/2 top-1/2 -ml-[75px] -mt-[75px] size-[150px] rounded-full bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--brand-fill)_34%,transparent),transparent)]"
          />
        )}
        <p style={PAYMENTS_AMOUNT} className="relative mx-auto w-fit text-[56px] font-semibold leading-[68px] tabular-nums tracking-[-0.045em]"><span aria-hidden>{usd(amount * here)}</span><span className="sr-only">{usd(amount)}</span></p>
      </motion.div>
      <div aria-hidden className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full origin-left rounded-full bg-brand-fill" style={{ transform: `scaleX(${here})` }} /></div>
    </div>
  );
}
