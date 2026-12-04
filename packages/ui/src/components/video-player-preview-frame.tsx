"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "../lib/cn";

interface PreviewFrameProps {
  src: string;
  /** Where the pointer is along the timeline, from 0 to 100. */
  percent: number;
  /** Whether the pointer is on the timeline. Nothing is fetched until it first is. */
  active: boolean;
}

/**
 * The frame at the moment under the pointer, shown above the timeline. It is a second, silent copy of the
 * video that is moved to that moment, so it needs no thumbnails made ahead of time. It asks for one frame at
 * a time: a new moment waits until the last one has arrived.
 */
export function PreviewFrame({ src, percent, active }: PreviewFrameProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const wanted = useRef(percent);
  const [used, setUsed] = useState(false);
  const [shown, setShown] = useState(false);

  if (active && !used) setUsed(true);

  /* Moves the copy to the wanted moment, unless it is still fetching the last one. */
  const catchUp = () => {
    const video = ref.current;
    if (!video || video.seeking || !Number.isFinite(video.duration)) return;
    const time = (wanted.current / 100) * video.duration;
    if (Math.abs(video.currentTime - time) > 0.05) video.currentTime = time;
  };

  useEffect(() => {
    wanted.current = percent;
    if (active) catchUp();
  }, [percent, active, used]);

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
