"use client";

import { EASE_OUT_EXPO } from "@livepeer/ui";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";

import { MediaStill } from "../media/media-still";
import { useLink } from "../shell/link";
import type { Shape } from "./mediums";
import { useShots } from "./shots";

const SHOWN_MS = 12_000;
const THUMB: Record<Shape, string> = { "16:9": "aspect-video", "9:16": "aspect-[9/16]", "1:1": "aspect-square" };
const SAYS = { video: "Your shot is ready", image: "Your image is ready", audio: "Your audio is ready" } as const;

/** On any other page, says that what was asked for in Create is ready, with a small picture of it. It opens it. */
export function ReadyNotice() {
  const Link = useLink();
  const { ready } = useShots();
  const [gone, setGone] = useState<string | null>(null);
  const id = ready?.id ?? null;
  useEffect(() => {
    if (!id) return;
    const timer = setTimeout(() => setGone(id), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [id]);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[88px] z-40 flex justify-center px-4 md:bottom-6">
      <AnimatePresence>
        {ready && ready.id !== gone ? (
          <motion.div
            key={ready.id}
            initial={{ opacity: 0, y: 16, scale: 0.94, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.15 } }}
            transition={{ duration: 0.42, ease: EASE_OUT_EXPO }}
            className="pointer-events-auto"
          >
            <Link href={`/studio/create/${ready.request.kind}`} className="flex items-center gap-3 whitespace-nowrap rounded-[18px] border border-hairline bg-popover p-1.5 pr-[18px] text-body font-medium text-popover-foreground shadow-float">
              <span className={`relative h-11 overflow-hidden rounded-xl ${THUMB[ready.request.aspect]}`}>
                <MediaStill image={ready.image} video={ready.video} artwork={ready.artwork} still eager />
              </span>
              {SAYS[ready.request.kind]}
            </Link>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
