"use client";

import type { MockArtwork as Artwork } from "@livepeer/api-client/types";
import { EASE_OUT_EXPO, VideoPlayer } from "@livepeer/ui";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";

import { MockArtwork } from "./mock-artwork";

/** A picture or a video that was made, or a still it starts from. */
export interface Footage {
  image: string | null;
  video: string | null;
  /** Shown in place of either on sample data. */
  artwork: Artwork;
}

/** Before there is anything to show: light passes over the frame now and then. */
export function Waiting() {
  return <div aria-hidden className="absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-foreground/6 to-transparent motion-safe:animate-sweep [animation-duration:2.4s] motion-reduce:hidden" />;
}

/** What was made, coming into focus in its frame. A video plays by itself, without sound, unless less motion was asked for. */
export function Film({ footage: { image, video, artwork }, says, settled = false }: { footage: Footage; /** What a picture shows, in words. */ says: string; /** It has been seen before, so it is simply there. */ settled?: boolean }) {
  const still = useReducedMotion() ?? false;
  return (
    <motion.div
      data-made
      initial={settled ? false : { opacity: 0, scale: 1.08, filter: "blur(24px) saturate(1.5)" }}
      animate={{ opacity: 1, scale: 1, filter: "blur(0px) saturate(1)" }}
      transition={{ duration: still ? 0.3 : 1.5, ease: [0.3, 0.1, 0.2, 1] }}
      // Over the frame's border, so that the box is the exact shape and no line shows beside the picture.
      className="absolute -inset-px"
    >
      {video ? <VideoPlayer src={video} autoPlay={!still} muted loop className="size-full" />
        // eslint-disable-next-line @next/next/no-img-element -- the instance's own file, at the size it was made
        : image ? <img src={image} alt={says} className="size-full object-contain" />
        : <MockArtwork artwork={artwork} still={still} />}
    </motion.div>
  );
}

const GLOW_MS = 200;

/** A video's colours, a few times a second, on a canvas small enough to cost nothing. */
function VideoLight({ within }: { within: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const timer = setInterval(() => {
      const film = document.querySelector<HTMLVideoElement>(`${within} video`);
      if (film && film.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) canvas.current?.getContext("2d")?.drawImage(film, 0, 0, 24, 24);
    }, GLOW_MS);
    return () => clearInterval(timer);
  }, [within]);
  return <canvas ref={canvas} width={24} height={24} className="size-full" />;
}

/** Something that was made, as light: the same picture again, for whoever blurs it. */
export function Light({ footage: { image, video, artwork }, within = "[data-made]" }: { footage: Footage; /** Where the video is playing, as a selector. */ within?: string }) {
  if (video) return <VideoLight within={within} />;
  // eslint-disable-next-line @next/next/no-img-element -- the instance's own file, seen elsewhere on the page too
  return image ? <img src={image} alt="" className="size-full object-cover" /> : <MockArtwork artwork={artwork} still />;
}

/**
 * The light of what was made, past the edge of the surface it is on. The first time, it reaches further before it settles.
 * On a light page the dark parts of a picture are lifted, so that they don't read as a dirty shadow.
 */
export function Glow({ footage, first }: { footage: Footage; first: boolean }) {
  return (
    <motion.div
      aria-hidden
      initial={{ opacity: 0, scale: first ? 0.8 : 1 }}
      animate={first ? { opacity: [0, 1, 0.5], scale: [0.8, 1.05, 1] } : { opacity: 0.5, scale: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.24 } }}
      transition={first ? { duration: 2.6, times: [0, 0.4, 1], ease: "easeInOut" } : { duration: 0.9, ease: EASE_OUT_EXPO }}
      className="pointer-events-none absolute inset-x-0 -top-[4%] bottom-[6%] -z-10 overflow-hidden rounded-[50px] [filter:blur(46px)_contrast(0.5)_brightness(1.75)_saturate(3)] dark:[filter:blur(46px)_saturate(1.5)] sm:-inset-x-[7%]"
    >
      <Light footage={footage} />
    </motion.div>
  );
}
