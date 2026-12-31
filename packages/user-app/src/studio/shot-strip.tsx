"use client";

import type { Generation, MediaItem } from "@livepeer/api-client/types";
import { EASE_OUT_EXPO, cn } from "@livepeer/ui";
import { TriangleAlert } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { stillFrom } from "@livepeer/api-client/generation-inputs";
import { ShotDots } from "../chat/shot-dots";
import { FrameDots } from "../home/frame-dots";
import { MediaStill } from "../media/media-still";
import { useLink } from "../shell/link";
import type { MediumSpec, Shape } from "./mediums";
import { isOpen } from "./shots";
import { Waveform } from "./waveform";

const LISTED = 12;
const nothing = () => undefined;
const TILE: Record<Shape, string> = { "16:9": "aspect-video", "9:16": "aspect-[9/16]", "1:1": "aspect-square" };
const BOX = "relative block h-24 overflow-hidden rounded-tool bg-background ring-1 ring-hairline ring-inset outline-none transition-transform duration-300 ease-out-expo focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]";
const shapeOf = (kind: MediaItem["kind"], shape: Shape): string => (kind === "audio" ? "aspect-video" : TILE[shape]);

export interface ShotStripProps {
  spec: MediumSpec;
  kind: MediaItem["kind"];
  /** What this visit asked for that isn't on the surface above. */
  shots: ReadonlyArray<Generation>;
  /** Library items that are already shown above. */
  above: ReadonlySet<string>;
  onChoose: (shot: Generation) => void;
  /** Reads the library. Absent for a guest, who has none. */
  loadLibrary?: (() => Promise<MediaItem[]>) | undefined;
}

/** What has been made before, under what is being made now. */
export function ShotStrip({ spec, kind, shots, above, onChoose, loadLibrary }: ShotStripProps) {
  const Link = useLink();
  const [library, setLibrary] = useState<ReadonlyArray<MediaItem> | null>(null);
  const load = useRef(loadLibrary);
  useEffect(() => {
    let gone = false;
    // Without it there is still everything made here. The library has a page of its own that says when it didn't load.
    void (load.current?.() ?? Promise.resolve([])).catch(() => []).then((items) => !gone && setLibrary(items.filter((item) => item.kind === kind && item.source === "generation")));
    return () => {
      gone = true;
    };
  }, [kind]);

  const here = new Set([...above, ...shots.flatMap(({ media_id }) => (media_id ? [media_id] : []))]);
  const before = (library ?? []).filter(({ id }) => !here.has(id)).slice(0, LISTED);
  if (library !== null && shots.length === 0 && before.length === 0) {
    return above.size > 0 ? null : (
      <div className="mx-auto mt-10 max-w-[360px] text-center">
        <h2 className="text-body font-semibold text-foreground">{spec.empty.title}</h2>
        <p className="mt-1 text-body text-muted-foreground">{spec.empty.body}</p>
      </div>
    );
  }
  return (
    <section aria-label={spec.yours} aria-busy={library === null} className="mt-8">
      <div className="mb-2.5 flex items-center justify-between px-1">
        <h2 className="text-body font-medium text-foreground">{spec.yours}</h2>
        <Link href="/studio/library" className="rounded-full text-[13px] font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground">Library</Link>
      </div>
      <ul className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:px-0">
        <AnimatePresence initial={false} mode="popLayout">
          {shots.map((shot) => {
            const { request, state, artwork } = shot;
            const words = request.prompt || spec.noun;
            return (
              <motion.li key={shot.media_id ?? shot.id} layout="position" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.42, ease: EASE_OUT_EXPO }} className="shrink-0">
                <button type="button" onClick={() => onChoose(shot)} aria-label={`${words}${isOpen(shot) ? ", being made" : state === "failed" ? ", didn’t finish" : ""}`} className={cn(BOX, shapeOf(kind, request.aspect))}>
                  {state === "succeeded" ? <MediaStill image={shot.image} video={shot.video} artwork={artwork} still eager /> : stillFrom(shot.inputs) ? <MediaStill image={stillFrom(shot.inputs)} artwork={artwork} still eager className="[filter:saturate(0.4)]" /> : state === "failed" ? <FrameDots strength={0.4} /> : null}
                  {state === "succeeded" && kind === "audio" ? <span className="text-white"><Waveform seed={artwork.seed} /></span> : null}
                  {isOpen(shot) ? <ShotDots state={state === "queued" ? "waiting" : "making"} travels={false} onRevealed={nothing} onDone={nothing} /> : state === "failed" ? <TriangleAlert aria-hidden className="absolute right-2 top-2 size-4 text-caution" /> : null}
                </button>
              </motion.li>
            );
          })}
          {before.map((item) => (
            <motion.li key={item.id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} className="shrink-0">
              <Link href={`/studio/library?item=${encodeURIComponent(item.id)}`} aria-label={item.title} className={cn(BOX, shapeOf(kind, item.aspect))}>
                <MediaStill image={item.image} video={item.video} artwork={item.artwork} still />
                {kind === "audio" ? <span className="text-white"><Waveform seed={item.artwork.seed} /></span> : null}
              </Link>
            </motion.li>
          ))}
        </AnimatePresence>
        {library === null ? Array.from({ length: 5 }, (_, index) => <li key={index} aria-hidden className={cn("h-24 shrink-0 animate-breathe rounded-tool bg-muted", index % 3 === 1 ? "aspect-square" : "aspect-video")} />) : null}
      </ul>
    </section>
  );
}
