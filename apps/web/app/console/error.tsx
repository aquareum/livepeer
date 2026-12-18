"use client";

import { Button } from "@livepeer/ui";

/** A console view whose read failed, inside the console's own frame, so the rest of it is still there. */
export default function OperatorError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 pb-12 pt-5 md:px-6">
      <div role="alert" className="flex flex-col items-center gap-3 rounded-card border border-dashed border-input px-6 py-12 text-center">
        <p className="text-[13px] text-muted-foreground">This view didn’t load. The engine may not be answering; System says whether it is.</p>
        <Button size="sm" onClick={reset}>Try again</Button>
      </div>
    </div>
  );
}
