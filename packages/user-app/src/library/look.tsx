"use client";

import type { MediaItem } from "@livepeer/api-client/types";
import { VideoPlayer } from "@livepeer/ui";
import { motion, useReducedMotion } from "motion/react";

import { MediaStill } from "../media/media-still";
import { Waveform } from "../studio/waveform";

/** Something from the library, filling the box it is given. What its tile showed is under it, so nothing blinks as it is opened. */
export function Look({ item, here }: { item: MediaItem; /** It is the one being looked at, and not the next one waiting beside it. */ here: boolean }) {
  const calm = useReducedMotion() ?? false;
  const { kind, image, video, artwork, description } = item;
  return (
    <>
      <MediaStill image={image} video={video} artwork={artwork} still={!here || calm} eager />
      {kind === "audio" ? <span className="text-white"><Waveform seed={artwork.seed} /></span> : null}
      {here && video ? (
        <div data-watching className="absolute inset-0"><VideoPlayer src={video} autoPlay={!calm} muted loop className="size-full bg-transparent" /></div>
      ) : kind === "image" && image ? (
        // All of it, over the part of it that the tile had room for.
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3, delay: here ? 0.2 : 0 }} className="absolute inset-0 bg-[#070708]">
          {/* eslint-disable-next-line @next/next/no-img-element -- the instance's own file, at the size it was made */}
          <img src={image} alt={description} draggable={false} className="size-full object-contain" />
        </motion.div>
      ) : null}
    </>
  );
}
