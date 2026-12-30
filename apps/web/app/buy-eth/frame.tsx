import { Badge } from "@livepeer/ui";
import type { ReactNode } from "react";

/** The one narrow card of the pages where ETH is bought. `note` says so when no money moves. */
export function BuyEthFrame({ mark, title, note, children }: { mark: ReactNode; title: string; note: string | null; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-[420px] rounded-sheet border border-hairline bg-card p-6 text-center sm:p-8">
        <div className="mx-auto size-24">{mark}</div>
        {note ? <div className="mt-3 flex justify-center"><Badge>{note}</Badge></div> : null}
        <h1 className="mt-3 text-balance text-title font-semibold tracking-[-0.01em]">{title}</h1>
        {children}
      </div>
    </main>
  );
}
