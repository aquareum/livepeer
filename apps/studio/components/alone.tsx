import type { ReactNode } from "react";

/** One thing to say and one thing to do, in the middle of the page. */
export function Alone({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[420px] flex-col items-center justify-center px-4 text-center">
      <h1 className="text-balance text-title font-semibold tracking-[-0.01em]">{title}</h1>
      <p role="status" className="mt-3 text-body text-muted-foreground">{body}</p>
      <div className="mt-6">{children}</div>
    </main>
  );
}
