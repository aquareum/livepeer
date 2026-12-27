import { cn } from "@livepeer/ui";
import type { CSSProperties } from "react";

/**
 * What was asked for, where the picture of it will be. Light passes through the words while it is being made. They take
 * their size from the frame. `scale` is for a frame drawn smaller than it is, so that they still look the size they were.
 */
export function Words({ children, lit = true, scale = 1 }: { children: string; lit?: boolean; scale?: number }) {
  return (
    <div style={{ "--one": `${1 / scale}px` } as CSSProperties} className="absolute inset-0 grid place-items-center px-[11%] text-center font-medium leading-[1.4] tracking-[-0.014em] [container-type:size]">
      <span
        className={cn(
          "line-clamp-5 text-balance text-[clamp(calc(13*var(--one)),5cqi,calc(20*var(--one)))] [overflow-wrap:anywhere]",
          lit ? "animate-words-light bg-[linear-gradient(100deg,var(--subtle-foreground)_35%,var(--foreground)_50%,var(--subtle-foreground)_65%)] bg-[length:300%_100%] bg-clip-text text-transparent motion-reduce:bg-none motion-reduce:text-muted-foreground" : "text-muted-foreground",
        )}
      >
        {children}
      </span>
    </div>
  );
}
