"use client";

import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import { cn } from "../lib/cn";
import { Button } from "./button";
import { Card } from "./layout";

export interface MakingCardProps {
  /** What is being made, for a screen reader. */
  label: string;
  /** It, drawn. It stays while the words beside it change. */
  picture: ReactNode;
  /** What is happening to it, said under it. Left out, the picture has its half to itself. */
  under?: ReactNode;
  /** It is being made right now. Closing would lose what can only be shown once, so it stays open until it is there. */
  busy: boolean;
  /** `picture` is where it is on the screen, for `lift`. */
  onClose: (picture: HTMLElement | null) => void;
  /** The words beside it, with an `h2` that can take the focus. `close` is what the cross does. */
  children: (close: () => void) => ReactNode;
}

/** The first field on a computer. On a touch screen the keyboard would cover what just opened, so the heading. */
const first = (card: HTMLElement) => (window.matchMedia("(hover: hover)").matches ? card.querySelector<HTMLElement>("[data-first]") : null) ?? card.querySelector<HTMLElement>("h2");

/** A card for making one thing, where the list of them is: the thing on one half, and the words about it on the other. */
export function MakingCard({ label, picture, under, busy, onClose, children }: MakingCardProps) {
  const card = useRef<HTMLDivElement>(null);
  const drawn = useRef<HTMLSpanElement>(null);
  const close = () => {
    if (!busy) onClose(drawn.current);
  };
  useEffect(() => {
    if (!card.current) return;
    card.current.scrollIntoView({ block: "nearest" });
    first(card.current)?.focus({ preventScroll: true });
  }, []);
  return (
    // A menu opened from the card is outside it on the page and inside it here, so Escape in one closes the menu alone.
    <div ref={card} role="group" aria-label={label} onKeyDown={(event) => event.key === "Escape" && !event.defaultPrevented && event.currentTarget.contains(event.target as Node) && close()} className="scroll-my-4 text-[14px] leading-5">
      <Card className="relative grid gap-3.5 p-3.5 sm:p-[18px] md:grid-cols-2 md:gap-[18px]">
        <div className={cn("relative flex items-center justify-center rounded-media border border-hairline bg-muted md:h-auto md:min-h-[332px] md:pb-0", under === undefined ? "h-40" : "h-52 pb-16")}>
          <span ref={drawn} className="block drop-shadow-[0_8px_9px_rgb(20_20_24/0.26)] dark:drop-shadow-[0_8px_9px_rgb(0_0_0/0.55)]">{picture}</span>
          {under ? <div className="absolute inset-x-3 bottom-3 flex justify-center md:bottom-6">{under}</div> : null}
        </div>
        <div className="flex min-w-0 flex-col justify-center md:px-3">
          <Button size="icon-sm" variant="ghost" aria-label="Close" disabled={busy} onClick={close} className="absolute right-5 top-5 z-10"><X /></Button>
          {children(close)}
        </div>
      </Card>
    </div>
  );
}
