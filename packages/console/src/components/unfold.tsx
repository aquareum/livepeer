"use client";

import { cn } from "@livepeer/ui";
import { useState, type ReactNode } from "react";

/**
 * Opens and closes what it holds in place, from its own height to nothing. What it holds is there only while it is open or
 * on its way shut, so a long list doesn't carry a closed one in every row.
 */
export function Unfold({ open, onClosed, children }: { open: boolean; onClosed?: () => void; children: ReactNode }) {
  const [there, setThere] = useState(open);
  if (open && !there) setThere(true);
  if (!there) return null;
  return (
    <div
      inert={!open}
      className={cn("grid transition-[grid-template-rows,opacity] ease-out-expo starting:grid-rows-[0fr] starting:opacity-0", open ? "grid-rows-[1fr] duration-300" : "grid-rows-[0fr] opacity-0 duration-200")}
      onTransitionEnd={(event) => {
        if (open || event.target !== event.currentTarget || event.propertyName !== "grid-template-rows") return;
        setThere(false);
        onClosed?.();
      }}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}
