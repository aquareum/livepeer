"use client";

import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useRef, type ReactNode } from "react";

import { cn } from "../lib/cn";

export interface WelcomeProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string | undefined;
  /** The mark over the title. */
  mark: ReactNode;
  /** A picture of the place, behind the mark, that fades into the window. */
  sky?: { image: string; /** A colour it takes on, as #rrggbb. */ tint?: string | null } | null;
  children: ReactNode;
}

/** The window that lets someone in: a glimpse of the place, its mark, one question. A tray on phones, as `Sheet` is. */
export function Welcome({ open, onOpenChange, title, description, mark, sky = null, children }: WelcomeProps) {
  const from = useRef<HTMLElement | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-[3px] data-[state=closed]:animate-[fade-out_150ms_ease-out] data-[state=open]:animate-[fade-in_240ms_ease-out]" />
        <Dialog.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          onOpenAutoFocus={(event) => {
            from.current = document.activeElement as HTMLElement | null;
            // The first way in, rather than the way out.
            const first = (event.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>("[data-first]");
            if (!first) return;
            event.preventDefault();
            first.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(event) => {
            // It has no trigger of its own, so the keyboard goes back to where it was.
            event.preventDefault();
            from.current?.focus({ preventScroll: true });
          }}
          className={cn(
            "fixed inset-x-2 bottom-2 z-50 max-h-[calc(100dvh-16px)] overflow-y-auto overflow-x-hidden rounded-sheet border border-glass-edge bg-popover text-popover-foreground shadow-float outline-none light:border-hairline",
            "data-[state=closed]:animate-[pop-out_150ms_var(--ease-out-expo)] data-[state=open]:animate-[sheet-in_320ms_var(--ease-out-expo)]",
            "sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[392px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:data-[state=open]:animate-[pop-in_240ms_var(--ease-out-expo)]",
          )}
        >
          {sky ? (
            <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[184px] overflow-hidden" style={{ maskImage: "linear-gradient(to bottom, black 34%, transparent 96%)", WebkitMaskImage: "linear-gradient(to bottom, black 34%, transparent 96%)" }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- already on the page behind, at this address */}
              <img src={sky.image} alt="" className="size-full origin-[50%_62%] scale-[1.45] object-cover object-[50%_46%]" />
              {sky.tint ? <div className="absolute inset-0 opacity-50 mix-blend-color" style={{ backgroundColor: sky.tint }} /> : null}
            </div>
          ) : null}
          <div className="relative px-7 pb-3 pt-[60px]">
            <div className="flex flex-col items-center text-center">
              <div aria-hidden className={cn("mb-10 inline-flex", sky && "text-white")}>{mark}</div>
              <Dialog.Title className="text-balance break-words text-[24px] font-semibold leading-[30px] tracking-[-0.02em]">{title}</Dialog.Title>
              {description ? <Dialog.Description className="mt-1.5 text-[15px] leading-[22px] text-muted-foreground">{description}</Dialog.Description> : null}
            </div>
            <div className="mt-6">{children}</div>
          </div>
          <Dialog.Close
            aria-label="Close"
            className={cn("absolute right-3 top-3 inline-flex size-10 items-center justify-center rounded-full transition-[background-color,color,scale] duration-200 active:scale-[0.92]", sky ? "text-white/75 hover:bg-white/10 hover:text-white" : "text-muted-foreground hover:bg-hover hover:text-foreground")}
          >
            <X className="size-[18px]" />
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
