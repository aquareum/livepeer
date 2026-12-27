"use client";

import { cn, useUnderway } from "@livepeer/ui";

/** A quiet mark on a page's name in the navigation: something there is new, said in words to a screen reader. */
export function Mark({ says, tone = "foreground" }: { says: string; /** Amber or red for something that needs doing. */ tone?: "foreground" | "caution" | "destructive" }) {
  return (
    <>
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", tone === "caution" ? "bg-caution" : tone === "destructive" ? "bg-destructive" : "bg-foreground")} />
      <span className="sr-only">, {says}</span>
    </>
  );
}

/** Beside Jobs while something started in this tab is going, and a dot once it has finished, until Jobs is opened. */
export function JobsUnderway() {
  const { going, finished } = useUnderway();
  if (going === 0 && !finished) return null;
  return (
    <>
      <span aria-hidden className={cn("size-3 shrink-0 rounded-full transition-[background-color,border-color,transform] duration-300 ease-out-expo", going > 0 ? "animate-spin border-2 border-hairline border-t-foreground" : "scale-[0.6] bg-brand-fill")} />
      <span className="sr-only">, {going > 0 ? "a job is running" : "a job finished"}</span>
    </>
  );
}
