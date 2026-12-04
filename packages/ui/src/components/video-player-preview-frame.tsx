"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

import { cn } from "../lib/cn";

interface PreviewFrameProps {
  src: string;
  /** The timeline the pointer moves along. */
  timeline: RefObject<HTMLElement | null>;
}

/**
 * The frame at the moment under the pointer, shown above the timeline. It is a second, silent copy of the
 * video that is moved to that moment, so it needs no thumbnails made ahead of time. Nothing is fetched until
 * the pointer first reaches the timeline, and it asks for one frame at a time: a new moment waits until the
 * last one has arrived.
 *
 * It reads the pointer from the timeline itself. The player moves its preview with a style, without drawing
 * this again, so a position handed down from it goes stale while the pointer moves.
 */
export function PreviewFrame({ src, timeline }: PreviewFrameProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const wanted = useRef(0);
  const [used, setUsed] = useState(false);
  const [shown, setShown] = useState(false);

  /* Moves the copy to the wanted moment, unless it is still fetching the last one. */
  const catchUp = () => {
    const video = ref.current;
    if (!video || video.seeking || !Number.isFinite(video.duration)) return;
    const time = wanted.current * video.duration;
    if (Math.abs(video.currentTime - time) > 0.05) video.currentTime = time;
  };

  useEffect(() => {
    const element = timeline.current;
    if (!element) return;
    const follow = (event: PointerEvent) => {
      const box = element.getBoundingClientRect();
      if (box.width === 0) return;
      const along = (event.clientX - box.left) / box.width;
      const fraction = Math.min(1, Math.max(0, getComputedStyle(element).direction === "rtl" ? 1 - along : along));
      wanted.current = fraction;
      setUsed(true);
      catchUp();
    };
    element.addEventListener("pointerenter", follow);
    element.addEventListener("pointermove", follow);
    element.addEventListener("pointerdown", follow);
    return () => {
      element.removeEventListener("pointerenter", follow);
      element.removeEventListener("pointermove", follow);
      element.removeEventListener("pointerdown", follow);
    };
  }, [timeline]);

  if (!used) return null;

  return (
    <video
      ref={ref}
      src={src}
      muted
      playsInline
      preload="auto"
      tabIndex={-1}
      aria-hidden
      disablePictureInPicture
      onLoadedMetadata={catchUp}
      onSeeked={() => {
        setShown(true);
        catchUp();
      }}
      className={cn("h-20 w-auto max-w-44 rounded-field bg-black object-cover shadow-float ring-1 ring-white/20 transition-opacity duration-200 ease-out-expo", shown ? "opacity-100" : "opacity-0")}
    />
  );
}
