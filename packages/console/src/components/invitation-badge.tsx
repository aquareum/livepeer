"use client";

import { BrandWordmark, useBrand } from "@livepeer/ui";
import { AnimatePresence, motion } from "motion/react";

import { EmptyPortrait } from "./portrait";

const METAL = "bg-[linear-gradient(135deg,#5b5b64,#2c2c31_55%,#141416)] text-[#ffffffb8] dark:bg-[linear-gradient(135deg,#f1f1f4,#c4c4cb_55%,#8d8d96)] dark:text-[#1c1c1fb0]";

/** A badge for whoever is being invited, with a place for them and what they join as. In the same greys as a key. */
export function InvitationBadge({ role }: { /** Null for someone who only uses the instance. */ role: string | null }) {
  const brand = useBrand();
  const as = role ?? "No role";
  return (
    <span aria-hidden className={`relative block max-md:[zoom:0.86] h-[138px] w-[236px] overflow-hidden rounded-[20px] text-left shadow-[inset_0_0_0_1px_rgb(255_255_255/0.2)] ${METAL}`}>
      <span className="absolute inset-0 bg-[linear-gradient(118deg,rgb(255_255_255/0.3),rgb(255_255_255/0.04)_42%,transparent_43%)]" />
      {/* Where a strap goes through, so it shows what is behind. */}
      <span className="absolute left-1/2 top-[11px] h-2 w-[38px] -translate-x-1/2 rounded-full bg-muted shadow-[inset_0_1px_2px_rgb(0_0_0/0.35)]" />
      <EmptyPortrait className="absolute left-[18px] top-[41px] size-[60px]" />
      <span className="absolute left-[92px] top-12 text-[12px] leading-[18px] opacity-80">{role === null ? "Joins with" : "Joins as"}</span>
      <span className="absolute left-[92px] top-[66px] text-[22px] font-semibold leading-7 tracking-[-0.018em]">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={as} initial={{ opacity: 0, y: 6, filter: "blur(3px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0 }} transition={{ duration: 0.28 }} className="inline-block whitespace-nowrap">{as}</motion.span>
        </AnimatePresence>
      </span>
      {/* A logo in colours of its own may not show on metal, so then it is the name in type. */}
      <span className="absolute bottom-4 right-[18px] flex max-w-[190px] overflow-hidden opacity-75"><BrandWordmark brand={brand.tint ? brand : { name: brand.name, tint: true }} className="h-[9px] text-[11px]" /></span>
    </span>
  );
}
