import { cn } from "@livepeer/ui";
import type { ReactNode } from "react";

/** One thing to say and one thing to do, in the middle of the page. */
export function Alone({ title, body, under = false, children }: { title: string; body: string; /** Whether something is over it on the page. */ under?: boolean; children: ReactNode }) {
  return (
    <main className={cn("relative mx-auto flex max-w-[420px] flex-col items-center justify-center px-4 text-center", under ? "flex-1 pb-[16vh]" : "min-h-dvh")}>
      <h1 className="text-balance text-title font-semibold tracking-[-0.01em]">{title}</h1>
      <p role="status" className="mt-3 text-body text-muted-foreground">{body}</p>
      <div className="mt-6">{children}</div>
    </main>
  );
}
