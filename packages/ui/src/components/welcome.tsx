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
  /** A picture of the place. Out of focus, it gives the window its colour. */
  sky?: string | null;
  /** The floor the window stands on. */
  floor?: ReactNode;
  children: ReactNode;
}

/** The window that lets someone in: the place's own light, one question. A tray on phones, as `Sheet` is. */
export function Welcome({ open, onOpenChange, title, description, sky = null, floor, children }: WelcomeProps) {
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
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden opacity-90 brightness-[0.42] light:opacity-15 light:brightness-100">
              {/* eslint-disable-next-line @next/next/no-img-element -- already on the page behind, at this address */}
              <img src={sky} alt="" className="size-full scale-[1.6] object-cover object-[60%_40%] blur-[44px]" />
            </div>
          ) : null}
          {floor ? <div aria-hidden className="absolute inset-x-0 bottom-0 h-[128px] overflow-hidden rounded-b-[inherit] [mask-image:linear-gradient(to_bottom,transparent_30%,black_75%)]">{floor}</div> : null}
          <div className={cn("relative px-6 pt-6", floor ? "pb-[84px]" : "pb-3")}>
            <Dialog.Title className="page-title text-balance break-words pr-10">{title}</Dialog.Title>
            {description ? <Dialog.Description className="mt-1 text-[15px] leading-[22px] text-muted-foreground">{description}</Dialog.Description> : null}
            <div className="mt-6">{children}</div>
          </div>
          <Dialog.Close
            aria-label="Close"
            className="absolute right-4 top-6 inline-flex size-10 items-center justify-center rounded-full text-muted-foreground transition-[background-color,color,scale] duration-200 hover:bg-hover hover:text-foreground active:scale-[0.92]"
          >
            <X className="size-[18px]" />
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
