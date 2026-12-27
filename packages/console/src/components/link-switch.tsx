"use client";

import { cn } from "@livepeer/ui";
import { motion } from "motion/react";
import { useEffect, useId, useState, type ComponentType, type ReactNode } from "react";

type SwitchLink = ComponentType<{ href: string; className?: string; children: ReactNode; "aria-current"?: "page" | undefined }>;

/**
 * A choice of views, as links, so each can be kept and come back to. The thumb slides to the one pressed at once, and
 * `data-waiting` is on the switch until its page arrives, for what it changes to show that it is on its way.
 */
export function LinkSwitch<T extends string>({ name, value, options, bare = false, Link }: { name: string; value: T; options: ReadonlyArray<{ value: T; label: string; href: string }>; /** Without the track behind it, where what is around it is quiet. */ bare?: boolean; Link: SwitchLink }) {
  const thumb = useId();
  const [pressed, setPressed] = useState<T | null>(null);
  useEffect(() => setPressed(null), [value]);
  const shown = pressed ?? value;
  return (
    <nav aria-label={name} data-waiting={pressed !== null && pressed !== value ? "" : undefined} className={cn("isolate inline-flex h-8 shrink-0 items-center rounded-full p-0.5", !bare && "bg-secondary")}>
      {options.map((option) => (
        <span key={option.value} className="relative" onClick={(event) => !event.metaKey && !event.ctrlKey && !event.shiftKey && setPressed(option.value)}>
          {option.value === shown ? <motion.span aria-hidden layoutId={thumb} transition={{ type: "spring", stiffness: 420, damping: 36 }} className={cn("absolute inset-0 rounded-full", bare ? "bg-foreground/[0.08]" : "bg-panel shadow-sm")} /> : null}
          <Link
            href={option.href}
            aria-current={option.value === value ? "page" : undefined}
            className={cn("relative z-10 inline-flex h-7 items-center whitespace-nowrap rounded-full px-3 text-[12px] font-medium transition-colors", option.value === shown ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {option.label}
          </Link>
        </span>
      ))}
    </nav>
  );
}
