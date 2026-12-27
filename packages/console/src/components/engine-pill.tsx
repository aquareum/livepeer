"use client";

import type { EngineHealth } from "@livepeer/api-client";
import { cn, Popover, PopoverContent, PopoverTrigger } from "@livepeer/ui";
import { ChevronDown } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

import { ago } from "./format";

/** How the engine is, in one word and a dot, on Home. Pressed, it opens to what else is known, and to System for the rest. */
export function EnginePill({ health, system, Link }: { health: EngineHealth; system: string; Link: ComponentType<{ href: string; className?: string; children: ReactNode }> }) {
  const { ready } = health;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="group inline-flex h-8 items-center gap-2 rounded-full border border-hairline bg-card pl-3 pr-2.5 text-[13px] outline-none transition-colors hover:bg-hover focus-visible:ring-1 focus-visible:ring-ring">
          <span aria-hidden className={cn("size-2 rounded-full", ready ? "bg-brand" : "bg-destructive")} />
          {ready ? "Engine ready" : "Engine not working"}
          <ChevronDown aria-hidden className="size-3.5 text-muted-foreground transition-transform duration-300 ease-out-expo group-data-[state=open]:rotate-180" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[260px] p-0 text-[13px]">
        <dl className="px-4 py-2">
          {[
            ["Costs updated", health.cost_sync_error ?? ago(health.cost_sync_at)],
            ["Version", health.version],
          ].map(([term, value]) => (
            <div key={String(term)} className="flex items-center justify-between gap-4 py-1.5"><dt className="text-muted-foreground">{term}</dt><dd className="tabular-nums">{value}</dd></div>
          ))}
        </dl>
        <Link href={system} className="block rounded-b-[inherit] border-t border-hairline px-4 py-2.5 text-muted-foreground transition-colors hover:bg-hover hover:text-foreground">Open System</Link>
      </PopoverContent>
    </Popover>
  );
}
