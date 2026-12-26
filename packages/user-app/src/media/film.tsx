"use client";

import type { MockArtwork as Artwork } from "@livepeer/api-client/types";
import { cn, EASE_OUT_EXPO, Travels, VideoPlayer } from "@livepeer/ui";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";

import type { Shape } from "../studio/mediums";
import { MediaStill } from "./media-still";
import { MockArtwork } from "./mock-artwork";

/** A picture or a video that was made, or a still it starts from. */
export interface Footage {
  image: string | null;
  video: string | null;
  /** Shown in place of either on sample data. */
  artwork: Artwork;
}

/** The ground what was asked for is written on, and what came of it is shown on. It is the same one the whole way through. */
export function Well({ className, children }: { className?: string; children: ReactNode }) {
  return <Travels name="well" resizes className={cn("relative overflow-hidden rounded-[18px] border border-hairline bg-muted", className)}>{children}</Travels>;
}

const FRAME: Record<Shape, string> = {
  "16:9": "aspect-video w-full",
  "9:16": "aspect-[9/16] w-[min(100%,250px)]",
  "1:1": "aspect-square w-[min(100%,400px)]",
};
const THUMB: Record<Shape, string> = { "16:9": "aspect-video w-24", "9:16": "aspect-[9/16] w-[54px]", "1:1": "aspect-square w-16" };

/** The frame before there is anything in it: light passes over it now and then. */
export function Waiting({ shape }: { /** Null for what isn't a picture or a video. */ shape: Shape | null }) {
  return (
    <Well className={cn("mx-auto", shape ? FRAME[shape] : "h-40")}>
      <div aria-hidden className="absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-foreground/6 to-transparent motion-safe:animate-sweep [animation-duration:2.4s] motion-reduce:hidden" />
    </Well>
  );
}

/** What was made, coming into focus. A video plays by itself, without sound, unless less motion was asked for. */
export function Film({ footage: { image, video, artwork }, says, shape }: { footage: Footage; /** What a picture shows, in words. */ says: string; shape: Shape }) {
  const still = useReducedMotion() ?? false;
  return (
    <Well className={cn("mx-auto", FRAME[shape])}>
      <motion.div
        data-made
        initial={{ opacity: 0, scale: 1.08, filter: "blur(24px) saturate(1.5)" }}
        animate={{ opacity: 1, scale: 1, filter: "blur(0px) saturate(1)" }}
        transition={{ duration: still ? 0.3 : 1.5, ease: [0.3, 0.1, 0.2, 1] }}
        className="absolute inset-0"
      >
        {video ? <VideoPlayer src={video} autoPlay={!still} muted loop className="size-full" />
          // eslint-disable-next-line @next/next/no-img-element -- the instance's own file, at the size it was made
          : image ? <img src={image} alt={says} className="size-full object-contain" />
          : <MockArtwork artwork={artwork} still={still} />}
      </motion.div>
    </Well>
  );
}

/** What was made, small, beside the code that makes it. */
export function Thumb({ footage: { image, video, artwork }, shape }: { footage: Footage; shape: Shape }) {
  return <Well className={cn("shrink-0 rounded-xl", THUMB[shape])}><MediaStill image={image} video={video} artwork={artwork} still eager /></Well>;
}

const GLOW_MS = 200;

/** A video's colours, a few times a second, on a canvas small enough to cost nothing. */
function VideoLight() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const timer = setInterval(() => {
      const film = document.querySelector<HTMLVideoElement>("[data-made] video");
      if (film && film.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) canvas.current?.getContext("2d")?.drawImage(film, 0, 0, 24, 24);
    }, GLOW_MS);
    return () => clearInterval(timer);
  }, []);
  return <canvas ref={canvas} width={24} height={24} className="size-full" />;
}

/**
 * The light of what was made, past the edge of the surface it is on. The first time, it reaches further before it settles.
 * On a light page the dark parts of a picture are lifted, so that they don't read as a dirty shadow.
 */
export function Glow({ footage: { image, video, artwork }, first }: { footage: Footage; first: boolean }) {
  return (
    <motion.div
      aria-hidden
      initial={{ opacity: 0, scale: first ? 0.8 : 1 }}
      animate={first ? { opacity: [0, 1, 0.5], scale: [0.8, 1.05, 1] } : { opacity: 0.5, scale: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.24 } }}
      transition={first ? { duration: 2.6, times: [0, 0.4, 1], ease: "easeInOut" } : { duration: 0.9, ease: EASE_OUT_EXPO }}
      className="pointer-events-none absolute inset-x-0 -top-[4%] bottom-[6%] -z-10 overflow-hidden rounded-[50px] [filter:blur(46px)_contrast(0.5)_brightness(1.75)_saturate(3)] dark:[filter:blur(46px)_saturate(1.5)] sm:-inset-x-[7%]"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- the picture above again, as light */}
      {video ? <VideoLight /> : image ? <img src={image} alt="" className="size-full object-cover" /> : <MockArtwork artwork={artwork} still />}
    </motion.div>
  );
}
