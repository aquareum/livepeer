import { cn } from "@livepeer/ui";
import type { ReactNode } from "react";

/** One thing to say and one thing to do, in the middle of the page. */
export function Alone({ title, body, under = false, children }: { title: string; body: string; /** Whether something is over it on the page. */ under?: boolean; children: ReactNode }) {
  return (
    <main className={cn("relative mx-auto flex max-w-[640px] flex-col items-center justify-center px-4 text-center", under ? "flex-1 pb-[16vh]" : "min-h-dvh")}>
      <h1 className="page-title text-balance">{title}</h1>
      <p role="status" className="mt-3.5 text-[17px] leading-[1.5] text-muted-foreground">{body}</p>
      <div data-floor-edge className="mt-7 pb-12">{children}</div>
    </main>
  );
}
