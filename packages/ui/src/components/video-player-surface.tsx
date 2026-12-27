"use client";

import {
  BufferingIndicator,
  Container,
  Controls,
  createPlayer,
  ErrorDialog,
  FullscreenButton,
  Gesture,
  Hotkey,
  MuteButton,
  PlayButton,
  StatusAnnouncer,
  Time,
  TimeSlider,
} from "@videojs/react";
import { Video, videoFeatures } from "@videojs/react/video";
import { useRef } from "react";
import { LoaderCircle, Maximize, Minimize, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";

import { cn } from "../lib/cn";
import type { VideoPlayerProps } from "./video-player";
import { PreviewFrame } from "./video-player-preview-frame";

const { Player } = createPlayer({ features: videoFeatures });

/* Controls sit on footage, not on the page, so they are white on a dark scrim in both themes. */
const CONTROL =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-full text-white transition-[background-color,transform] duration-200 ease-out-expo hover:bg-white/15 active:scale-[0.92] data-hidden:hidden [&_svg]:size-[18px]";

const FADE = "transition-opacity duration-300 ease-out-expo not-data-visible:opacity-0";

/**
 * The player itself: Video.js for state, keyboard and accessibility, our tokens for the look.
 * Screens import `VideoPlayer`, which loads this file only when a video is about to be watched.
 */
export default function VideoPlayerSurface({ src, poster, autoPlay, muted, loop, preload = "metadata", onEnded, className }: VideoPlayerProps) {
  const timeline = useRef<HTMLDivElement>(null);

  return (
    <Player>
      <Container className={cn("group/player relative overflow-hidden bg-black", className)}>
        <Video
          src={src}
          {...(poster ? { poster } : {})}
          {...(autoPlay ? { autoPlay } : {})}
          {...(muted ? { muted } : {})}
          {...(loop ? { loop } : {})}
          {...(onEnded ? { onEnded } : {})}
          preload={preload}
          playsInline
          fallback={null}
          className="absolute inset-0 size-full object-contain"
        />

        <Gesture type="tap" pointer="mouse" action="togglePaused" />
        <Gesture type="tap" pointer="touch" action="toggleControls" />
        <Gesture type="doubletap" pointer="mouse" action="toggleFullscreen" />

        <BufferingIndicator
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
          render={(props, state) => <div {...props}>{state.visible ? <LoaderCircle className="size-7 animate-spin text-white/90" aria-hidden /> : null}</div>}
        />

        <Controls.Root>
          <Controls.Backdrop className={cn("pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/70 to-transparent", FADE)} />
          <Controls.Content
            data-player-controls
            className={cn(
              "absolute inset-x-0 bottom-0 flex items-center gap-1 px-2 pb-2 pt-6 transition-opacity duration-300 ease-out-expo",
              "[&:not([data-visible]):not(:has(:focus-visible))]:pointer-events-none [&:not([data-visible]):not(:has(:focus-visible))]:opacity-0",
            )}
          >
            <PlayButton
              className={CONTROL}
              render={(props, state) => (
                <button type="button" {...props}>
                  {state.ended ? <RotateCcw aria-hidden /> : state.paused ? <Play className="translate-x-px fill-current" aria-hidden /> : <Pause className="fill-current" aria-hidden />}
                </button>
              )}
            />

            <Time.Group className="shrink-0 px-1 text-caption font-medium tabular-nums text-white/90">
              <Time.Value type="current" />
              <Time.Separator className="px-1 text-white/50" />
              <Time.Value type="duration" />
            </Time.Group>

            <TimeSlider.Root ref={timeline} className="group/slider relative mx-2 flex h-9 min-w-0 flex-1 cursor-pointer touch-none items-center">
              <TimeSlider.Track className="relative h-1 w-full overflow-hidden rounded-full bg-white/25">
                <TimeSlider.Buffer className="absolute inset-y-0 left-0 w-(--media-slider-buffer) bg-white/30" />
                <TimeSlider.Fill className="absolute inset-y-0 left-0 w-(--media-slider-fill) bg-white" />
              </TimeSlider.Track>
              <TimeSlider.Preview
                overflow="clamp"
                className="pointer-events-none absolute bottom-full mb-1 flex flex-col items-center gap-1.5 opacity-0 transition-opacity duration-200 ease-out-expo data-dragging:opacity-100 data-pointing:opacity-100"
                render={(props) => (
                  <div {...props}>
                    <PreviewFrame src={src} timeline={timeline} />
                    <TimeSlider.Value type="pointer" className="rounded-full bg-black/70 px-2 py-0.5 text-caption font-medium tabular-nums text-white backdrop-blur-md" />
                  </div>
                )}
              />
              <TimeSlider.Thumb className="absolute left-(--media-slider-fill) size-3 -translate-x-1/2 scale-0 rounded-full bg-white shadow-float transition-transform duration-200 ease-out-expo group-hover/slider:scale-100 group-data-dragging/slider:scale-100 focus-visible:scale-100" />
            </TimeSlider.Root>

            <MuteButton
              className={CONTROL}
              render={(props, state) => (
                <button type="button" {...props}>
                  {state.muted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
                </button>
              )}
            />
            <FullscreenButton
              className={CONTROL}
              render={(props, state) => (
                <button type="button" {...props}>
                  {state.fullscreen ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
                </button>
              )}
            />
          </Controls.Content>
        </Controls.Root>

        <Hotkey keys="Space" action="togglePaused" />
        <Hotkey keys="k" action="togglePaused" />
        <Hotkey keys="m" action="toggleMuted" />
        <Hotkey keys="f" action="toggleFullscreen" />
        <Hotkey keys="ArrowLeft" action="seekStep" value={-1} />
        <Hotkey keys="ArrowRight" action="seekStep" value={1} />

        <StatusAnnouncer className="sr-only" />

        <ErrorDialog.Root>
          <ErrorDialog.Popup className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/85 px-6 text-center not-data-open:hidden">
            <ErrorDialog.Title className="text-body font-medium text-white">This video didn't play</ErrorDialog.Title>
            <ErrorDialog.Description className="text-caption text-white/70">Check your connection, then close this and press play again.</ErrorDialog.Description>
            <ErrorDialog.Close className="mt-2 inline-flex h-8 items-center rounded-full bg-white/15 px-3 text-caption font-medium text-white transition-colors duration-200 ease-out-expo hover:bg-white/25">
              Close
            </ErrorDialog.Close>
          </ErrorDialog.Popup>
        </ErrorDialog.Root>
      </Container>
    </Player>
  );
}
