import { Button } from "@livepeer/ui";
import type { ReactNode } from "react";

/** The buttons a list is narrowed with, in one line. Where they don't fit, the line slides sideways, out to the edges of the window. */
export function Filters({ children }: { children: ReactNode }) {
  return (
    // The room above and below is for the ring around a button with focus, which would be cut off.
    <div role="group" aria-label="Narrow the list" className="-mx-4 -my-1 flex min-w-0 gap-1.5 overflow-x-auto px-4 py-1 scrollbar-none md:mx-0 md:px-1 md:-ml-1">
      {children}
    </div>
  );
}

/** The end of a list there is more of. What it adds goes under what is there, so nobody loses their place. */
export function ShowMore({ onMore, adding, shown }: { /** Null when that is all of them. */ onMore: (() => void) | null; /** Whether more are on their way. */ adding: boolean; /** How many are listed, in words: "50 jobs". */ shown: string }) {
  return (
    <>
      <p role="status" className="sr-only">{shown} shown.</p>
      {onMore ? (
        <div className="mt-4 flex justify-center">
          <Button size="sm" className="h-9 px-4 text-[13px]" aria-disabled={adding} onClick={() => !adding && onMore()}>{adding ? "Loading…" : "Show more"}</Button>
        </div>
      ) : null}
    </>
  );
}
