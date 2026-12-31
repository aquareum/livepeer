"use client";

import { Button, Popover, PopoverClose, PopoverContent, PopoverTrigger, cn } from "@livepeer/ui";
import { MoreHorizontal, type LucideIcon } from "lucide-react";

export interface KeyAction {
  label: string;
  icon: LucideIcon;
  run: () => void;
  /** It ends something. */
  ends?: true;
}

/** What can be done with a key on a list, behind one button. */
export function KeyMenu({ name, actions }: { name: string; actions: ReadonlyArray<KeyAction> }) {
  if (actions.length === 0) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`More for ${name}`}><MoreHorizontal /></Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[180px]">
        {actions.map(({ label, icon: Icon, run, ends }) => (
          <PopoverClose key={label} asChild>
            <button type="button" onClick={run} className={cn("flex h-9 w-full items-center gap-2.5 rounded-field px-2.5 text-left text-body outline-none transition-colors hover:bg-hover focus-visible:bg-hover [&_svg]:size-4", ends && "text-destructive")}><Icon aria-hidden />{label}</button>
          </PopoverClose>
        ))}
      </PopoverContent>
    </Popover>
  );
}
