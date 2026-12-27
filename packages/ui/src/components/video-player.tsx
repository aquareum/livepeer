"use client";

import { lazy, Suspense } from "react";

import { cn } from "../lib/cn";

export interface VideoPlayerProps {
  src: string;
  /** A still shown until the first frame is ready. */
  poster?: string;
  /** Start as soon as it loads. Use only after the person pressed play: browsers block sound otherwise. */
  autoPlay?: boolean;
  /** Start without sound, which lets something finished a while after it was asked for play by itself. */
  muted?: boolean;
  loop?: boolean;
  preload?: "none" | "metadata" | "auto";
  onEnded?: () => void;
  /** Sizes and places the player. It fills this box and letterboxes the footage inside it. */
  className?: string;
}

/* The player library loads the first time a video is about to be watched, never with the page. */
const Surface = lazy(() => import("./video-player-surface"));

/**
 * The one player for footage people watch: play, scrub, mute, fullscreen, keyboard and screen reader support.
 * Decorative loops and thumbnails stay plain `<video>` elements.
 */
export function VideoPlayer(props: VideoPlayerProps) {
  return (
    <Suspense
      fallback={
        <div className={cn("relative overflow-hidden bg-black", props.className)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a still standing in for the player; its box is already sized */}
          {props.poster ? <img src={props.poster} alt="" className="absolute inset-0 size-full object-contain" /> : null}
        </div>
      }
    >
      <Surface {...props} />
    </Suspense>
  );
}
