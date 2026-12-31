"use client";

import { cn } from "@livepeer/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { ShotDots } from "../chat/shot-dots";

/** A picture that comes sooner than this is simply there: most do, and dots for an instant would only flicker. */
const SLOW_MS = 300;
/** How long the dots wait for one before they give way to whatever is there. */
const PATIENCE_MS = 12_000;

/**
 * A picture or a video in a tile, which develops out of dots when it is slow to come. Goes straight inside the tile,
 * which clips it and has a ground of its own. Nothing is drawn for a tile that isn't on the screen.
 */
export function Develops({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"there" | "waiting" | "arrived" | "under">("there");

  useEffect(() => {
    const box = ref.current;
    const media = box?.querySelector<HTMLImageElement | HTMLVideoElement>("img, video");
    if (!box || !media) return;
    const here = () => (media instanceof HTMLVideoElement ? media.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA : media.complete);
    if (here()) return;
    let slow: ReturnType<typeof setTimeout> | undefined;
    let patience: ReturnType<typeof setTimeout> | undefined;
    const arrive = () => {
      clearTimeout(slow);
      clearTimeout(patience);
      seen.disconnect();
      setState((now) => (now === "waiting" ? "arrived" : now));
    };
    // One that can't be shown has nothing to develop into.
    const fail = () => {
      arrive();
      setState("there");
    };
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      seen.disconnect();
      slow = setTimeout(() => {
        if (here()) return;
        setState("waiting");
        patience = setTimeout(fail, PATIENCE_MS);
      }, SLOW_MS);
    });
    seen.observe(box);
    const ready = media instanceof HTMLVideoElement ? "loadeddata" : "load";
    media.addEventListener(ready, arrive);
    media.addEventListener("error", fail);
    return () => {
      clearTimeout(slow);
      clearTimeout(patience);
      seen.disconnect();
      media.removeEventListener(ready, arrive);
      media.removeEventListener("error", fail);
    };
  }, []);

  return (
    <>
      <div ref={ref} className={cn("absolute inset-0", (state === "waiting" || state === "arrived") && "opacity-0")}>{children}</div>
      {state === "there" ? null : <ShotDots state={state === "waiting" ? "making" : "arrived"} travels={false} onRevealed={() => setState("under")} onDone={() => setState("there")} />}
    </>
  );
}
