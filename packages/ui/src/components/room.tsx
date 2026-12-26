"use client";

import { X } from "lucide-react";
import { motion, type MotionValue } from "motion/react";
import { Dialog } from "radix-ui";
import type { ReactNode } from "react";

import { EASE_OUT_EXPO } from "../lib/motion";

export interface RoomProps {
  /** What is being looked at, for someone who can't see it. */
  label: string;
  /** Whether the lights are coming back up. Whoever opened the room takes it away once they have. */
  leaving: boolean;
  /** Asks to leave: a touch, a key, or the close button. */
  onLeave: () => void;
  /** What lights the room, under everything else. */
  light?: ReactNode;
  /** There is something to do in here, so only Escape and the close button leave. */
  stays?: boolean;
  /** How dark it is, from 1 to 0, while something is being pulled away. */
  dark?: MotionValue<number>;
  children: ReactNode;
}

/**
 * The lights go down. Everything around goes dark so that one thing somebody made is all there is to look at. It is dark
 * in both themes, since it is about the picture and not the page. Any touch or key brings the lights back, unless it `stays`.
 */
export function Room({ label, leaving, onLeave, light, stays = false, dark, children }: RoomProps) {
  const fade = { initial: { opacity: 0 }, animate: { opacity: leaving ? 0 : 1 } } as const;
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onLeave()}>
      <Dialog.Portal>
        <Dialog.Overlay asChild>
          <motion.div style={dark ? { opacity: dark } : {}} className="fixed inset-0 z-50">
            <motion.div {...fade} transition={leaving ? { duration: stays ? 0.4 : 0.7, ease: "easeInOut" } : { duration: stays ? 0.5 : 1.1, ease: EASE_OUT_EXPO }} className="absolute inset-0 bg-[#070708]" />
          </motion.div>
        </Dialog.Overlay>
        <Dialog.Content
          aria-describedby={undefined}
          // What is in here is looked at first. The keyboard finds what can be pressed from there.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
          }}
          onPointerDown={stays ? undefined : onLeave}
          onKeyDown={(event) => {
            if (!stays && event.key !== "Tab" && !event.metaKey && !event.ctrlKey && !event.altKey) onLeave();
          }}
          className="fixed inset-0 z-50 overflow-hidden text-white outline-none"
        >
          <Dialog.Title className="sr-only">{label}</Dialog.Title>
          {light ? (
            <motion.div aria-hidden style={dark ? { opacity: dark } : {}} className="pointer-events-none absolute -inset-[12%]">
              <motion.div {...fade} transition={leaving ? { duration: stays ? 0.3 : 0.5 } : { duration: stays ? 0.9 : 2.4, delay: stays ? 0.1 : 0.5, ease: "easeInOut" }} className="absolute inset-0 [filter:blur(50px)_saturate(1.5)_brightness(0.4)]">
                {light}
              </motion.div>
            </motion.div>
          ) : null}
          {children}
          <motion.div {...fade} transition={leaving ? { duration: 0.15 } : { duration: 0.6, delay: stays ? 0.2 : 1.6 }} className="absolute right-3 top-[max(10px,env(safe-area-inset-top))]">
            <Dialog.Close aria-label="Close" className="inline-flex size-11 items-center justify-center rounded-full text-white/80 transition-[background-color,color,transform] duration-200 hover:bg-white/10 hover:text-white active:scale-[0.92]">
              <X className="size-5" />
            </Dialog.Close>
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
