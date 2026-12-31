"use client";

import { cn } from "@livepeer/ui";
import { AnimatePresence, motion } from "motion/react";
import { createContext, useContext } from "react";

import { AuroraSky } from "./aurora-sky";
import { LivingStill } from "./living-still";
import { StageFloor } from "./stage-floor";

export interface HomeBackdropProps {
  /** A looping, silent video. */
  video?: string | null;
  /** Still shown while the video loads, and in its place for reduced motion; with the aurora, its opening frame. */
  poster?: string | null;
  /** A photograph brought gently to life, used when there is no video. */
  image?: string | null;
  /** A colour of the place itself, as #rrggbb, that the light takes on. One fades out before the next fades in: a blend of two is a third. */
  tint?: string | null;
  /** Out while nothing answers. */
  lights?: "up" | "out";
  /** Draw a live aurora over the photograph, in place of any coloured glow in it. */
  aurora?: boolean;
  /** How much has been written in the box, from 0 to 1. */
  lit?: number;
}

/**
 * What sits behind the home screen's composer: the instance's own footage, a photograph brought to
 * life, or the lit floor of an empty set when it has neither. Over the first two a scrim keeps the headline and composer legible in both
 * themes, and it fades into the panel so the gallery below sits on a plain surface.
 */
export function HomeBackdrop({ video, poster, image, aurora = false, tint = null, lights = "up", lit = 0 }: HomeBackdropProps) {
  if (!video && !image) return <StageFloor tint={tint} lights={lights} lit={lit} />;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 h-[min(86dvh,820px)] overflow-hidden md:rounded-t-card"
      style={{ maskImage: "linear-gradient(to bottom, black 62%, transparent)", WebkitMaskImage: "linear-gradient(to bottom, black 62%, transparent)" }}
    >
      <div className={cn("absolute inset-0 transition-[filter] duration-900 ease-out-expo", lights === "out" && "brightness-[0.6] saturate-[0.1] light:brightness-[0.94]")}>
      {video ? (
        <>
          <video
            src={video}
            {...(poster ? { poster } : {})}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            className="absolute inset-0 size-full object-cover motion-reduce:hidden"
          />
          {poster ? (
            // eslint-disable-next-line @next/next/no-img-element -- a still for visitors who prefer reduced motion
            <img src={poster} alt="" className="absolute inset-0 hidden size-full object-cover motion-reduce:block" />
          ) : null}
        </>
      ) : image && aurora ? (
        <AuroraSky src={image} poster={poster ?? null} />
      ) : image ? (
        <LivingStill src={image} />
      ) : null}
      <AnimatePresence initial={false} mode="wait">
        {tint ? <motion.div key={tint} initial={{ opacity: 0 }} animate={{ opacity: 0.5 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }} className="absolute inset-0 mix-blend-color" style={{ backgroundColor: tint }} /> : null}
      </AnimatePresence>
      </div>
      <div
        className={cn(
          "absolute inset-0",
          // The drawn aurora paints its own pale sky in the light theme, so it needs only a light veil.
          image && aurora && !video
            ? "bg-[color-mix(in_oklch,var(--panel)_15%,transparent)] dark:bg-[color-mix(in_oklch,var(--panel)_22%,transparent)]"
            : "bg-[color-mix(in_oklch,var(--panel)_66%,transparent)] dark:bg-[color-mix(in_oklch,var(--panel)_22%,transparent)]",
        )}
      />
    </div>
  );
}

const BackdropContext = createContext<HomeBackdropProps | null>(null);
/** For the shell, which knows the instance's backdrop before the home page has been read. */
export const BackdropProvider = BackdropContext.Provider;

/** Whether words lie over an owner's own footage or photograph, and have to be brighter. */
export function useOverFootage(): boolean {
  const backdrop = useContext(BackdropContext);
  return Boolean(backdrop?.video || backdrop?.image);
}

/** The backdrop while the home page is still being read, so it is there from the first moment. */
export function OpeningBackdrop() {
  const backdrop = useContext(BackdropContext);
  return backdrop ? <HomeBackdrop {...backdrop} /> : null;
}
