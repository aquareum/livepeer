"use client";

import { cn } from "@livepeer/ui";
import { AnimatePresence, motion } from "motion/react";
import { createContext, useContext } from "react";

import { AuroraSky } from "./aurora-sky";
import { LivingStill } from "./living-still";

export interface HomeBackdropProps {
  /** A looping, silent video. */
  video?: string | null;
  /** Still shown while the video loads, and in its place for reduced motion; with the aurora, its opening frame. */
  poster?: string | null;
  /** A photograph brought gently to life, used when there is no video. */
  image?: string | null;
  /** A colour of the place itself, as #rrggbb, that the light takes on. One fades out before the next fades in: a blend of two is a third. */
  tint?: string | null;
  /** The lights: lowered while something is asked, and out while nothing answers. */
  lights?: "up" | "low" | "out";
  /** Draw a live aurora over the photograph, in place of any coloured glow in it. */
  aurora?: boolean;
}

/** Soft drifting light, when the instance has no footage or photograph of its own. */
function LightField() {
  return (
    <div className="absolute inset-0">
      {[
        "left-[-10%] top-[-20%] h-[70%] w-[60%] bg-[color-mix(in_oklch,var(--foreground)_16%,transparent)] [animation-duration:26s]",
        "right-[-15%] top-[10%] h-[65%] w-[55%] bg-[color-mix(in_oklch,var(--brand)_14%,transparent)] [animation-duration:34s] [animation-direction:alternate-reverse]",
        "bottom-[-25%] left-[20%] h-[60%] w-[60%] bg-[color-mix(in_oklch,var(--foreground)_10%,transparent)] [animation-duration:42s]",
      ].map((blob) => (
        <span key={blob} className={cn("absolute animate-drift rounded-full blur-[90px]", blob)} />
      ))}
    </div>
  );
}

/**
 * What sits behind the home screen's composer: the instance's own footage, a photograph brought to
 * life, or soft light when it has neither. A scrim keeps the headline and composer legible in both
 * themes, and it fades into the panel so the gallery below sits on a plain surface.
 */
export function HomeBackdrop({ video, poster, image, aurora = false, tint = null, lights = "up" }: HomeBackdropProps) {
  const media = Boolean(video || image);
  return (
    <>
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
        ) : (
          <LightField />
        )}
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
              : media
              ? "bg-[color-mix(in_oklch,var(--panel)_66%,transparent)] dark:bg-[color-mix(in_oklch,var(--panel)_22%,transparent)]"
              : "bg-[color-mix(in_oklch,var(--panel)_30%,transparent)]",
          )}
        />
      </div>
      {/* Over the whole page rather than the light alone, which ends partway down it. */}
      <div aria-hidden className={cn("pointer-events-none absolute inset-0 bg-background transition-opacity duration-600 md:rounded-card light:bg-panel", lights === "low" ? "opacity-70" : "opacity-0")} />
    </>
  );
}

const BackdropContext = createContext<HomeBackdropProps | null>(null);
/** For the shell, which knows the instance's backdrop before the home page has been read. */
export const BackdropProvider = BackdropContext.Provider;

/** The backdrop while the home page is still being read, so it is there from the first moment. */
export function OpeningBackdrop() {
  const backdrop = useContext(BackdropContext);
  return backdrop ? <HomeBackdrop {...backdrop} /> : null;
}
