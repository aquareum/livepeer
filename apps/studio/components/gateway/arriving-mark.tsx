"use client";

import { EASE_OUT_EXPO } from "@livepeer/ui";
import { useEffect, useRef } from "react";

import { GatewayMark, type GatewayLook } from "./mark";

/** The mark of the gateway someone has just connected to, going from the middle, where they found it, to the corner that is now theirs. */
export function ArrivingMark({ gateway, onLanded }: { gateway: GatewayLook; onLanded: () => void }) {
  const mark = useRef<HTMLDivElement>(null);
  const landed = useRef(onLanded);
  useEffect(() => {
    landed.current = onLanded;
  });
  useEffect(() => {
    // There is one for each width, and only one of them is shown.
    const corner = [...document.querySelectorAll<HTMLElement>("[data-account-corner]")].find((one) => one.offsetParent !== null)?.firstElementChild;
    const from = mark.current;
    if (!corner || !from || matchMedia("(prefers-reduced-motion: reduce)").matches) return landed.current();
    const [a, b] = [from.getBoundingClientRect(), corner.getBoundingClientRect()];
    const move = from.animate(
      [{ transform: "none", opacity: 1 }, { transform: `translate(${b.left + b.width / 2 - a.left - a.width / 2}px, ${b.top + b.height / 2 - a.top - a.height / 2}px) scale(${b.width / a.width})`, opacity: 1, offset: 0.85 }, { transform: `translate(${b.left + b.width / 2 - a.left - a.width / 2}px, ${b.top + b.height / 2 - a.top - a.height / 2}px) scale(${b.width / a.width})`, opacity: 0 }],
      { duration: 900, delay: 250, easing: `cubic-bezier(${EASE_OUT_EXPO.join(",")})`, fill: "both" },
    );
    move.onfinish = () => landed.current();
    return () => move.cancel();
  }, []);
  return (
    <div ref={mark} aria-hidden className="pointer-events-none fixed left-1/2 top-[52%] z-50 -ml-5 -mt-5">
      <GatewayMark gateway={gateway} className="size-10" />
    </div>
  );
}
