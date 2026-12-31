"use client";

import { Travels, cn } from "@livepeer/ui";
import type { ReactNode } from "react";

import type { Shape } from "./mediums";

/** What a shot is made in, empty until it is. It is the same one the whole way through. */
export function Frame({ className, children }: { className?: string; children: ReactNode }) {
  return <Travels name="frame" resizes className={cn("relative overflow-hidden rounded-media border border-hairline bg-background", className)}>{children}</Travels>;
}

const TALL = "h-[clamp(200px,calc(100dvh-500px),340px)] md:h-full";
/** How large one shot is in each shape. */
export const FRAME: Record<Shape, string> = {
  "16:9": "aspect-video w-full md:h-full md:w-auto",
  "9:16": `aspect-[9/16] ${TALL}`,
  "1:1": `aspect-square ${TALL}`,
};
/** The room the frame stands in. On a wide screen it is as tall whatever the shape, so the box under it never moves. */
export const SET = "relative isolate flex items-center justify-center md:h-[clamp(240px,calc(100dvh-410px),405px)]";

/** Studio's message box, wherever it is. */
export const BOX = "w-full rounded-media border border-input bg-card p-2 shadow-float transition-[border-color] duration-200 focus-within:border-foreground/30";
