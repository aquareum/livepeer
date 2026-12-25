"use client";

import { stillFrom } from "@livepeer/api-client/generation-inputs";
import type { Generation } from "@livepeer/api-client/types";
import { EASE_OUT_EXPO, VideoPlayer, cn } from "@livepeer/ui";
import { Clapperboard, Download, Flag, Play, RotateCcw, X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";

import { MediaStill } from "../media/media-still";
import { ResultReportSheet, resultReportTitle, type ResultReporting } from "../reporting/result-report";

export interface GenerationTileProps {
  generation: Generation;
  onReuse?: (generation: Generation) => void;
  onOpenInStudio?: (generation: Generation) => void;
  /** Cancels a job that is still waiting. Left out, a waiting tile has no Cancel. */
  onCancel?: (generation: Generation) => void;
  /** Makes it again after it failed. */
  onRetry?: (generation: Generation) => void;
  /** How a finished one is reported. Left out, it has no Report. */
  reporting?: ResultReporting | undefined;
  /** Show the prompt under the tile. */
  caption?: boolean;
}

const ASPECT_CLASS: Record<Generation["request"]["aspect"], string> = {
  "16:9": "aspect-video",
  "9:16": "aspect-[9/16]",
  "1:1": "aspect-square",
};

const STATE_LABEL: Record<Generation["state"], string> = {
  queued: "Waiting",
  running: "Making it",
  succeeded: "Ready",
  failed: "Didn’t finish",
};

/** Seconds since a moment, counted on this device while `running`. */
function useElapsed(since: string, running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return Math.max(0, Math.floor((now - Date.parse(since)) / 1000));
}

const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** A still waveform for an audio result, drawn from the result's seed. */
function Waveform({ seed }: { seed: number }) {
  return (
    <span aria-hidden className="absolute inset-x-6 inset-y-0 flex items-center justify-between">
      {Array.from({ length: 48 }, (_, index) => {
        const height = 18 + ((Math.sin(index * 0.9 + seed) + Math.sin(index * 0.37 + seed * 2) + 2) / 4) * 62;
        return <span key={index} className="w-[3px] rounded-full bg-white/70" style={{ height: `${height}%` }} />;
      })}
    </span>
  );
}

const TILE_ACTION = "inline-flex size-8 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-transform duration-200 ease-out-expo hover:bg-black/60 active:scale-[0.92]";

function TileAction({ label, children, onClick }: { label: string; children: React.ReactNode; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={TILE_ACTION}
    >
      {children}
    </button>
  );
}

/**
 * One tile from request to result. The frame is there from the start, out of focus and breathing;
 * as the job renders it sharpens into the finished shot. Nothing is swapped out.
 */
export function GenerationTile({ generation, onReuse, onOpenInStudio, onCancel, onRetry, reporting, caption = true }: GenerationTileProps) {
  const done = generation.state === "succeeded";
  const failed = generation.state === "failed";
  const working = !done && !failed;
  // Whoever runs the job may say how far along it is. The engine doesn't, and nothing is made up in its place.
  const percent = generation.progress === null ? null : Math.round(generation.progress * 100);
  const blur = done ? 0 : 28 - (generation.progress ?? 0) * 20;
  const elapsed = useElapsed(generation.created_at, working);
  const { kind, duration_seconds: duration, resolution } = generation.request;
  const audio = kind === "audio";
  const label = [duration ? `${duration}s` : null, resolution, kind === "image" ? generation.request.aspect : null]
    .filter(Boolean)
    .join(" · ");
  // A shot that is already finished when it first appears (a reloaded page) has nothing to announce.
  const [arrivedDone] = useState(done);
  const [playing, setPlaying] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const file = generation.image ?? generation.video;

  return (
    <motion.li
      layout
      initial={arrivedDone ? false : { opacity: 0, scale: 0.94, y: 12, filter: "blur(6px)" }}
      animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
      transition={{ duration: 0.36, ease: EASE_OUT_EXPO, layout: { type: "spring", stiffness: 420, damping: 36 } }}
      className="flex flex-col gap-2"
    >
      <div
        className={cn(
          "group relative w-full overflow-hidden rounded-media ring-1 ring-hairline",
          audio ? "aspect-[16/5]" : ASPECT_CLASS[generation.request.aspect],
          done && !arrivedDone && "animate-settle",
        )}
      >
        <div
          className={cn("absolute inset-0 transition-[filter,transform] duration-700 ease-out-expo", working && "animate-breathe")}
          style={{ filter: `blur(${blur}px) saturate(${done ? 1 : failed ? 0.15 : 0.7})`, transform: done ? "scale(1)" : "scale(1.12)" }}
        >
          {/* A shot that starts from an image, such as a character's portrait, shows that frame. */}
          <MediaStill image={generation.image ?? (generation.video ? null : stillFrom(generation.inputs))} video={generation.video} artwork={generation.artwork} still={!done} eager />
        </div>

        {done ? (
          <>
            {audio ? <Waveform seed={generation.artwork.seed} /> : null}
            {playing && generation.video ? (
              <VideoPlayer src={generation.video} autoPlay onEnded={() => setPlaying(false)} className="absolute inset-0" />
            ) : kind === "image" ? null : generation.video ? (
              <button type="button" onClick={() => setPlaying(true)} aria-label="Play" className="group/play absolute inset-0 flex items-center justify-center">
                <motion.span
                  initial={arrivedDone ? false : { scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.4, ease: [0.34, 1.2, 0.64, 1] }}
                  className="inline-flex size-12 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-md transition-transform duration-200 ease-out-expo group-hover/play:scale-105 group-active/play:scale-95"
                >
                  <Play className="size-5 translate-x-px fill-current" aria-hidden />
                </motion.span>
              </button>
            ) : (
            <span className="absolute inset-0 flex items-center justify-center">
              <motion.span
                initial={arrivedDone ? false : { scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.4, ease: [0.34, 1.2, 0.64, 1] }}
                className="inline-flex size-12 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-md"
              >
                <Play className="size-5 translate-x-px fill-current" aria-hidden />
              </motion.span>
            </span>
            )}
            <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity duration-200 group-focus-within:opacity-100 group-hover:opacity-100">
              {onOpenInStudio ? (
                <TileAction label="Open in Create" onClick={() => onOpenInStudio(generation)}><Clapperboard className="size-4" /></TileAction>
              ) : null}
              {onReuse ? (
                <TileAction label="Reuse these settings" onClick={() => onReuse(generation)}><RotateCcw className="size-4" /></TileAction>
              ) : null}
              {file ? (
                <a
                  href={file}
                  download={`${generation.request.prompt.split(/\s+/).slice(0, 6).join("-").replace(/[^\p{L}\p{N}-]/gu, "").toLowerCase() || (generation.video ? "video" : "picture")}.${generation.video ? "mp4" : "png"}`}
                  aria-label="Download"
                  title="Download"
                  className={TILE_ACTION}
                >
                  <Download className="size-4" />
                </a>
              ) : null}
              {reporting && generation.media_id ? (
                <TileAction label={resultReportTitle(kind)} onClick={() => setReportOpen(true)}><Flag className="size-4" /></TileAction>
              ) : null}
            </div>
            {playing ? null : (
              <span className="pointer-events-none absolute bottom-2 left-2 rounded-full bg-black/45 px-2 py-0.5 font-mono text-[11px] text-white backdrop-blur-md">
                {label}
              </span>
            )}
          </>
        ) : failed ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/35 px-5 text-center" role="status" aria-live="polite">
            <p className="max-w-[32ch] text-caption font-medium text-white">{generation.failure?.message ?? STATE_LABEL.failed}</p>
            {onRetry && generation.failure?.code !== "insufficient_credits" && generation.failure?.code !== "account_paused" ? (
              <button
                type="button"
                onClick={() => onRetry(generation)}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/90 px-3 text-caption font-medium text-black transition-transform duration-200 ease-out-expo hover:bg-white active:scale-[0.96]"
              >
                <RotateCcw className="size-3.5" aria-hidden />
                Try again
              </button>
            ) : null}
          </div>
        ) : (
          <>
            {onCancel && generation.state === "queued" ? (
              <div className="absolute right-2 top-2">
                <TileAction label="Cancel" onClick={() => onCancel(generation)}><X className="size-4" /></TileAction>
              </div>
            ) : null}
            {/* The words sit on a shade of their own, so they read over artwork of any brightness. */}
            <span aria-hidden className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/60 to-transparent" />
            <div className="absolute inset-x-3 bottom-3 flex flex-col gap-1.5" role="status" aria-live="polite">
              <div className="flex items-center gap-2.5">
                <span className="text-caption font-medium text-white">{STATE_LABEL[generation.state]}</span>
                <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/20">
                  {percent === null ? (
                    <span className="block h-full w-1/3 animate-sweep rounded-full bg-white/80" />
                  ) : (
                    <span className="block h-full rounded-full bg-white transition-[width] duration-700 ease-out" style={{ width: `${Math.max(4, percent)}%` }} />
                  )}
                </span>
                <span className="text-right font-mono text-[11px] tabular-nums text-white/80">{percent === null ? clock(elapsed) : `${percent}%`}</span>
              </div>
              {generation.state === "running" && generation.typical_seconds !== null ? (
                <span className="text-[11px] text-white/80">About {generation.typical_seconds} seconds. It can’t be stopped now.</span>
              ) : generation.state === "queued" && onCancel ? (
                <span className="text-[11px] text-white/80">Cancelling now costs nothing.</span>
              ) : null}
            </div>
          </>
        )}
      </div>
      {caption ? <p className="line-clamp-2 px-0.5 text-caption text-muted-foreground">{generation.request.prompt}</p> : null}
      {reporting && generation.media_id ? <ResultReportSheet open={reportOpen} onOpenChange={setReportOpen} mediaId={generation.media_id} kind={kind} reporting={reporting} /> : null}
    </motion.li>
  );
}
