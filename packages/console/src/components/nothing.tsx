"use client";

import { FrameDots, cn } from "@livepeer/ui";
import type { ReactNode } from "react";

/**
 * A list or a chart with nothing in it. Dots are something that will be there; where nothing is what someone wants, or what
 * they searched for, the card is plain.
 */
export function Nothing({ ahead = false, title, role, className, children }: { ahead?: boolean; /** What is missing, where the sentence alone wouldn't say. */ title?: string; role?: string; className?: string; children: ReactNode }) {
  return (
    <div role={role} className={cn("relative flex flex-col items-center justify-center overflow-hidden rounded-card border border-hairline px-6 text-center text-[13px] text-muted-foreground", ahead ? "min-h-[196px] bg-muted py-12" : "bg-card py-12", className)}>
      {ahead ? <FrameDots strength={0.62} /> : null}
      <div data-clear className="relative max-w-[56ch] text-balance">
        {title ? <h2 className="mb-1 text-body font-semibold text-foreground">{title}</h2> : null}
        {children}
      </div>
    </div>
  );
}
