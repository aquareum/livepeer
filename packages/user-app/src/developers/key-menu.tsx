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

/** What can be done with a key on a list, behind one button. `about` is what a narrow list has no room to say of it, and is above them there. */
export function KeyMenu({ name, about, actions }: { name: string; about: ReadonlyArray<string>; actions: ReadonlyArray<KeyAction> }) {
  if (actions.length === 0) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`More for ${name}`}><MoreHorizontal /></Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[220px] lg:w-[180px]">
        <div className="mb-1.5 border-b border-hairline px-2.5 pb-2.5 pt-1.5 text-caption text-muted-foreground lg:hidden">{about.map((line) => <p key={line} className="[overflow-wrap:anywhere]">{line}</p>)}</div>
        {actions.map(({ label, icon: Icon, run, ends }) => (
          <PopoverClose key={label} asChild>
            <button type="button" onClick={run} className={cn("flex h-9 w-full items-center gap-2.5 rounded-field px-2.5 text-left text-body outline-none transition-colors hover:bg-hover focus-visible:bg-hover [&_svg]:size-4", ends && "text-destructive")}><Icon aria-hidden />{label}</button>
          </PopoverClose>
        ))}
      </PopoverContent>
    </Popover>
  );
}
