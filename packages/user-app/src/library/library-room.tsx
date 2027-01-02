"use client";

import type { MediaItem, Offering } from "@livepeer/api-client/types";
import { Button, EASE_OUT_EXPO, Room } from "@livepeer/ui";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AnimatePresence, animate, motion, useDragControls, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";

import { Light } from "../media/film";
import { ResultReportSheet, type ResultReporting } from "../reporting/result-report";
import { lookBox } from "../studio/room-box";
import { Look } from "./look";
import { LookWords } from "./look-words";

export interface LibraryRoomProps {
  /** What can be gone through from here, in the library's order. */
  items: ReadonlyArray<MediaItem>;
  item: MediaItem;
  /** Goes to another of them. */
  onLook: (item: MediaItem) => void;
  /** It is back in its place. */
  onGone: () => void;
  mediaActions: ReadonlyArray<Offering>;
  remove: (item: MediaItem) => Promise<boolean>;
  /** Shares it where it isn't, and takes it back where it is. Absent where there is nobody to share with. */
  share: ((item: MediaItem) => Promise<boolean>) | undefined;
  onOpenInStudio: (item: MediaItem) => void;
  onUseInChat: (item: MediaItem) => void;
  onRunAction: (item: MediaItem, app: string) => void;
  reporting?: ResultReporting | undefined;
}

const RATIO: Record<MediaItem["aspect"], number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };
/** An audio clip has no picture, so its tile is a wide, short one whatever its shape says. */
const AUDIO_RATIO = 16 / 7;
const GAP = 24;
const CORNER = 16;
const MOVE = { duration: 0.52, ease: EASE_OUT_EXPO } as const;
/** How far, or how fast, something is dragged before letting go of it means it. */
const FAR = 80;
const FAST = 450;
/** What is under a finger that is there to be pressed or slid, and not to move the picture. */
const CONTROLS = "button, a, [data-player-controls], [data-words]";

const tileOf = (id: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-item="${CSS.escape(id)}"]`);

/** The size of the window, now and whenever it changes. */
function useWindow(): { width: number; height: number } {
  const [size, setSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => {
    const read = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  return size;
}

/**
 * Something from the library, with the lights down. It grows out of its tile and goes back to it. The ones beside it are
 * a swipe, an arrow key or a button away, and pulling it up or down puts it back.
 */
export function LibraryRoom({ items: listed, item, onLook, onGone, mediaActions, remove, share, onOpenInStudio, onUseInChat, onRunAction, reporting }: LibraryRoomProps) {
  const calm = useReducedMotion() ?? false;
  // A search that answers late can leave it out of the list. Then there is only this one to look at.
  const items = listed.some(({ id }) => id === item.id) ? listed : [item];
  const size = useWindow();
  const drag = useDragControls();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scale = useTransform(y, [-420, 0, 420], [0.7, 1, 0.7]);
  const dark = useTransform(y, [-420, 0, 420], [0.2, 1, 0.2]);
  const words = useTransform([x, y], ([across = 0, down = 0]: number[]) => Math.max(0, 1 - Math.abs(across) / 140 - Math.abs(down) / 120));
  // As it is pulled away it gets smaller, and the ones beside it would show.
  const beside = useTransform(y, [-40, 0, 40], [0, 1, 0]);
  const moving = useRef(false);
  const [reportOpen, setReportOpen] = useState(false);

  const boxOf = (of: MediaItem) => lookBox(of.kind === "audio" ? AUDIO_RATIO : RATIO[of.aspect], size);
  const box = boxOf(item);
  const at = items.findIndex(({ id }) => id === item.id);
  const away = size.width + GAP;

  const placeOf = (id: string) => {
    const tile = tileOf(id)?.getBoundingClientRect();
    if (!tile || tile.width === 0) return null;
    const scaled = tile.width / box.width;
    return { x: tile.left - box.x, y: tile.top - box.y, scale: scaled, borderRadius: CORNER / scaled };
  };
  // Only the first grows out of its tile. The ones after it come from beside it.
  const [start] = useState(() => placeOf(item.id));
  const [back, setBack] = useState<ReturnType<typeof placeOf> | "nowhere">(null);
  const leaving = back !== null;

  // Its tile is empty while it is out here.
  useLayoutEffect(() => {
    const tile = tileOf(item.id);
    if (!tile) return;
    tile.scrollIntoView({ block: "nearest" });
    tile.style.visibility = "hidden";
    return () => void (tile.style.visibility = "");
  }, [item.id]);
  // The next one is now the one in the middle, so what was dragged is let go of in the same moment.
  useLayoutEffect(() => {
    x.jump(0);
    moving.current = false;
  }, [item.id, x]);

  const gone = () => {
    const tile = tileOf(item.id);
    if (tile) tile.style.visibility = "";
    onGone();
    // Radix hands the focus back before the tile can be seen again, so it is handed on from here.
    requestAnimationFrame(() => tile?.focus({ preventScroll: true }));
  };
  const done = useRef(gone);
  done.current = gone;
  const leave = () => {
    if (leaving) return;
    setBack((calm ? null : placeOf(item.id)) ?? "nowhere");
    void animate(x, 0, MOVE);
    void animate(y, 0, MOVE);
  };
  useEffect(() => {
    if (back !== "nowhere") return;
    const timer = setTimeout(() => done.current(), 300);
    return () => clearTimeout(timer);
  }, [back]);

  const step = (by: 1 | -1) => {
    const next = items[at + by];
    if (moving.current || leaving) return;
    if (!next) return void animate(x, 0, MOVE);
    if (calm) return onLook(next);
    moving.current = true;
    void animate(x, -by * away, { duration: 0.42, ease: EASE_OUT_EXPO }).then(() => onLook(next));
  };

  const steps = useRef(step);
  steps.current = step;
  useEffect(() => {
    if (reportOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // The player has its own use for the arrows once someone is in it, and so has an open menu.
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || (event.target instanceof Element && event.target.closest("[data-watching], [data-radix-popper-content-wrapper]"))) return;
      if (event.key === "ArrowRight") steps.current(1);
      if (event.key === "ArrowLeft") steps.current(-1);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [reportOpen]);
  const onPointerDown = (event: PointerEvent) => {
    if (leaving || moving.current || !(event.target instanceof Element) || event.target.closest(CONTROLS)) return;
    drag.start(event);
  };
  const still = useCallback(() => Math.abs(x.get()) < 3 && Math.abs(y.get()) < 3, [x, y]);

  const near = [at - 1, at, at + 1].flatMap((index) => (items[index] ? [{ entry: items[index], offset: index - at }] : []));

  return (
    <Room
      stays
      label={item.title}
      leaving={leaving}
      onLeave={leave}
      dark={dark}
      light={
        <AnimatePresence initial={false}>
          <motion.div key={item.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.8 }} className="absolute inset-0"><Light footage={item} within="[data-watching]" /></motion.div>
        </AnimatePresence>
      }
    >
      <div onPointerDown={onPointerDown} onClick={(event) => event.target instanceof Element && event.target.matches("[data-room]") && still() && leave()} className="contents">
        <motion.div
          data-room
          drag={!leaving}
          dragControls={drag}
          dragListener={false}
          dragDirectionLock
          dragMomentum={false}
          dragElastic={1}
          dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
          onDragEnd={(_event, { offset, velocity }) => {
            if (Math.abs(offset.x) > Math.abs(offset.y)) {
              if (Math.abs(offset.x) > FAR || Math.abs(velocity.x) > FAST) step(offset.x < 0 ? 1 : -1);
            } else if (Math.abs(offset.y) > FAR || Math.abs(velocity.y) > FAST) leave();
          }}
          style={{ x, y, scale }}
          className="absolute inset-0 touch-none"
        >
          {near.map(({ entry, offset }) => {
            const its = boxOf(entry);
            const here = offset === 0;
            return (
              <motion.div
                key={entry.id}
                aria-hidden={!here}
                inert={!here}
                initial={here && start && !calm ? start : calm ? { opacity: 0 } : false}
                // Each of these says how clear it is. Where one leaves it out, the way back counts as over before it starts.
                animate={here && back && back !== "nowhere" ? { ...back, opacity: 1 } : { x: 0, y: 0, scale: 1, borderRadius: its.radius, ...(here ? { opacity: back === "nowhere" ? 0 : 1 } : {}) }}
                transition={MOVE}
                onAnimationComplete={() => here && back && back !== "nowhere" && gone()}
                style={{ left: its.x + offset * away, top: its.y, width: its.width, height: its.height, originX: 0, originY: 0, ...(here ? {} : { opacity: beside }) }}
                className="absolute overflow-hidden bg-[#111113] will-change-transform"
              >
                <Look item={entry} here={here} />
              </motion.div>
            );
          })}
        </motion.div>
        <motion.div style={{ opacity: words }} className="pointer-events-none absolute inset-0">
          <motion.div
            key={item.id}
            data-words
            initial={{ opacity: 0, y: 10, filter: "blur(4px)" }}
            animate={leaving ? { opacity: 0, transition: { duration: 0.12 } } : { opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={{ duration: 0.46, delay: 0.16, ease: EASE_OUT_EXPO }}
            className={box.beside ? "pointer-events-auto absolute top-1/2 w-[340px] -translate-y-1/2" : "pointer-events-auto absolute inset-x-0 bottom-0 px-5 pb-[max(22px,env(safe-area-inset-bottom))]"}
            style={box.beside ? { left: box.x + box.width + 48 } : {}}
          >
            <LookWords
              item={item}
              beside={box.beside}
              mediaActions={mediaActions}
              onOpenInStudio={() => onOpenInStudio(item)}
              onUseInChat={() => onUseInChat(item)}
              onRunAction={(app) => onRunAction(item, app)}
              onReport={reporting && item.source !== "upload" ? () => setReportOpen(true) : undefined}
              onShare={share && item.mine ? () => share(item) : undefined}
              // What someone else shared is theirs to delete.
              onDelete={share && !item.mine ? undefined : () => remove(item)}
            />
          </motion.div>
        </motion.div>
        {([-1, 1] as const).map((by) => (items[at + by] && !leaving ? (
          <Button key={by} variant="ghost" onClick={() => step(by)} aria-label={by === 1 ? "Next" : "Previous"} className={`absolute top-1/2 -mt-[22px] hidden size-11 px-0 text-white/80 hover:bg-white/10 hover:text-white [@media(hover:hover)]:inline-flex ${by === 1 ? "right-3" : "left-3"}`}>
            {by === 1 ? <ChevronRight /> : <ChevronLeft />}
          </Button>
        ) : null))}
      </div>
      {reporting ? <ResultReportSheet open={reportOpen} onOpenChange={setReportOpen} mediaId={item.id} kind={item.kind} reporting={reporting} /> : null}
    </Room>
  );
}
