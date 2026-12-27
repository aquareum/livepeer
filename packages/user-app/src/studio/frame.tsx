"use client";

import { Travels, cn } from "@livepeer/ui";
import type { ReactNode } from "react";

import type { Shape } from "./mediums";

/** The ground a shot is written on, which becomes the frame it is made in. It is the same one the whole way through. */
export function Frame({ className, children }: { className?: string; children: ReactNode }) {
  return <Travels name="frame" resizes className={cn("relative overflow-hidden rounded-[18px] border border-hairline bg-muted", className)}>{children}</Travels>;
}

/** How large one shot is in each shape. */
export const FRAME: Record<Shape, string> = {
  "16:9": "aspect-video w-full",
  // Short enough on a small phone that what is under it stays on the screen.
  "9:16": "aspect-[9/16] w-[clamp(132px,calc((100dvh-430px)*0.5625),250px)]",
  "1:1": "aspect-square w-[min(100%,400px)]",
};
