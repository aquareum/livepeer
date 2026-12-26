import { cn } from "@livepeer/ui";
import { useId } from "react";

import { bladeOf } from "./key-shape";

const METAL = "[--m1:#5b5b64] [--m2:#2c2c31] [--m3:#141416] [--mt:#ffffffb8] dark:[--m1:#f1f1f4] dark:[--m2:#c4c4cb] dark:[--m3:#8d8d96] dark:[--mt:#1c1c1fb0]";

/** A key, drawn in metal, with the first letter of its name on it. Greys only, like the ETH diamond: green is for what worked. */
export function KeyMark({ cuts, name, className }: { cuts: readonly number[]; name: string; className?: string }) {
  const id = useId();
  return (
    <svg aria-hidden viewBox="0 0 208 88" className={cn("block overflow-visible", METAL, className)}>
      <defs>
        <linearGradient id={`${id}-bow`} gradientUnits="userSpaceOnUse" x1="10" y1="0" x2="130" y2="100"><stop offset="0" stopColor="var(--m1)" /><stop offset=".55" stopColor="var(--m2)" /><stop offset="1" stopColor="var(--m3)" /></linearGradient>
        <linearGradient id={`${id}-blade`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--m1)" /><stop offset=".45" stopColor="var(--m2)" /><stop offset="1" stopColor="var(--m3)" /></linearGradient>
      </defs>
      <path d={bladeOf(cuts)} fill={`url(#${id}-blade)`} stroke="#fff" strokeOpacity=".16" />
      <path d="M80 38.5H181" stroke="#000" strokeOpacity=".28" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M80 40.5H181" stroke="#fff" strokeOpacity=".2" strokeLinecap="round" />
      <path fillRule="evenodd" fill={`url(#${id}-bow)`} d="M44 8C66 8 80 22 80 44S66 80 44 80S8 66 8 44S22 8 44 8ZM21 37.5A6.5 6.5 0 1 0 21 50.5A6.5 6.5 0 1 0 21 37.5Z" />
      <path d="M44 8.5C65.7 8.5 79.5 22.3 79.5 44S65.7 79.5 44 79.5S8.5 65.7 8.5 44S22.3 8.5 44 8.5Z" fill="none" stroke="#fff" strokeOpacity=".22" />
      <path d="M14 40C15 24 26 14 44 14C58 14 68 20 72 30C54 24 34 28 14 40Z" fill="#fff" fillOpacity=".14" />
      <text x="52" y="51.5" textAnchor="middle" className="fill-(--mt) text-[21px] font-semibold">{[...name.trim()][0]?.toUpperCase()}</text>
    </svg>
  );
}
