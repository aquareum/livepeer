import type { ApiKey } from "@livepeer/api-client/types";
import { cn } from "@livepeer/ui";
import type { ReactNode } from "react";

import { KeyMark } from "./key-mark";
import { cutsOf } from "./key-shape";

/** A key on a list: its picture, which is the one it was made with, beside what is said of it. */
export function KeyCell({ of: { id, prefix, label, status }, children }: { of: Pick<ApiKey, "id" | "prefix" | "label" | "status">; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span data-key={id} className={cn("block w-12 shrink-0 origin-left", status !== "active" && "opacity-35")}><KeyMark cuts={cutsOf(prefix)} name={label} className="w-full" /></span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
