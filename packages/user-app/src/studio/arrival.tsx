"use client";

import { stillFrom } from "@livepeer/api-client/generation-inputs";
import type { Generation } from "@livepeer/api-client/types";
import { Room } from "@livepeer/ui";
import { motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Light } from "../media/film";
import { MockArtwork } from "../media/mock-artwork";
import { roomBox } from "./room-box";
import { Words } from "./words";

const SOFT = [0.5, 0, 0.12, 1] as const;
/** When a video starts, which is about when it is in focus. */
const PLAY_AFTER_MS = 1100;
/** How long something that doesn't move, or can't be played, is looked at. */
const LOOK_MS = 4600;
const CORNER = 18;

export interface ArrivalProps {
  generation: Generation;
  /** Where the frame is on the page, now. */
  from: () => DOMRect | null;
  /** The lights are coming up: `at` is how far into the video it is, for the page to go on from. */
  onLeaving: (at: number) => void;
  /** It is back in its place, and still covers it. Whatever is under it can be shown. */
  onLanded: () => void;
  onGone: () => void;
}

/**
 * The first shot of a visit arrives. The lights go down, the frame its words were waiting in comes forward to fill the
 * window, and the words turn into the picture. It plays once and goes back to its place, or does at any touch or key.
 */
export function Arrival({ generation, from, onLeaving, onLanded, onGone }: ArrivalProps) {
  const { image, video, artwork, request, inputs } = generation;
  const film = useRef<HTMLVideoElement>(null);
  const [box] = useState(() => roomBox(request.aspect, { width: window.innerWidth, height: window.innerHeight }));
  const placeOf = useCallback(
    (at: DOMRect | null) => {
      if (!at || at.width === 0) return { x: 0, y: 0, scale: 1, borderRadius: box.radius };
      const scale = at.width / box.width;
      return { x: at.left - box.x, y: at.top - box.y, scale, borderRadius: CORNER / scale };
    },
    [box],
  );
  const [start] = useState(() => placeOf(from()));
  const [landed, setLanded] = useState(false);
  const [back, setBack] = useState<ReturnType<typeof placeOf> | null>(null);

  const leave = useCallback(() => {
    setBack((already) => {
      if (already) return already;
      return placeOf(from());
    });
  }, [from, placeOf]);

  const leaving = back !== null;
  const told = useRef(onLeaving);
  told.current = onLeaving;
  useEffect(() => {
    if (!leaving) return;
    const playing = film.current;
    playing?.pause();
    told.current(playing && !playing.ended ? playing.currentTime : 0);
  }, [leaving]);

  useEffect(() => {
    let look: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      const playing = film.current;
      const hold = () => void (look = setTimeout(leave, LOOK_MS - PLAY_AFTER_MS));
      if (playing) playing.play().catch(hold);
      else hold();
    }, PLAY_AFTER_MS);
    window.addEventListener("resize", leave);
    return () => {
      clearTimeout(timer);
      clearTimeout(look);
      window.removeEventListener("resize", leave);
    };
  }, [leave]);

  const still = stillFrom(inputs);
  return (
    <Room label={request.kind === "video" ? "Your video is ready" : "Your image is ready"} leaving={leaving} onLeave={leave} light={<Light footage={generation} within="[data-arriving]" />}>
      <motion.div
        data-arriving
        style={{ left: box.x, top: box.y, width: box.width, height: box.height, originX: 0, originY: 0 }}
        initial={start}
        animate={back ?? { x: 0, y: 0, scale: 1, borderRadius: box.radius }}
        transition={{ duration: leaving ? 0.9 : 1.25, ease: SOFT }}
        onAnimationComplete={() => {
          if (!leaving) return;
          setLanded(true);
          onLanded();
        }}
        className="absolute text-foreground will-change-transform"
      >
        {/* A video under it is only drawn once it can be seen, so this one stays a moment longer. */}
        <motion.div animate={{ opacity: landed ? 0 : 1 }} transition={{ duration: 0.25, delay: 0.12 }} onAnimationComplete={() => landed && onGone()} className="absolute inset-0 overflow-hidden rounded-[inherit] bg-muted">
          <motion.div initial={{ opacity: 1, filter: "blur(0px)" }} animate={{ opacity: 0, filter: "blur(14px)" }} transition={{ duration: 0.9, ease: "easeIn" }} className="absolute inset-0">
            {still ? (
              // eslint-disable-next-line @next/next/no-img-element -- the frame it starts from, already on the page
              <img src={still} alt="" className="size-full object-cover" />
            ) : <Words scale={start.scale}>{request.prompt}</Words>}
          </motion.div>
          <motion.div
            initial={{ opacity: 0, scale: 1.12, filter: "blur(28px) saturate(1.6)" }}
            animate={{ opacity: [0, 1, 1], scale: [1.12, 1.07, 1], filter: ["blur(28px) saturate(1.6)", "blur(14px) saturate(1.4)", "blur(0px) saturate(1)"] }}
            transition={{ duration: 2.1, times: [0, 0.35, 1], ease: [0.3, 0.1, 0.2, 1] }}
            className="absolute inset-0"
          >
            {video ? <video ref={film} src={video} muted playsInline preload="auto" onEnded={leave} onError={() => setTimeout(leave, LOOK_MS)} className="size-full object-contain" />
              // eslint-disable-next-line @next/next/no-img-element -- the instance's own file, at the size it was made
              : image ? <img src={image} alt={request.prompt} className="size-full object-contain" />
              : <MockArtwork artwork={artwork} />}
          </motion.div>
        </motion.div>
      </motion.div>
    </Room>
  );
}
