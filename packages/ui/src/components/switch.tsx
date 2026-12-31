"use client";

import { Switch as SwitchPrimitive } from "radix-ui";
import type { ComponentProps } from "react";

import { cn } from "../lib/cn";

/** On is ink, like every other primary state. Never the brand colour. `quiet` is for a list of them, where a column of ink would be all anyone saw. */
export function Switch({ className, quiet = false, ...props }: ComponentProps<typeof SwitchPrimitive.Root> & { quiet?: boolean }) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "inline-flex h-6 w-10 shrink-0 items-center rounded-full bg-input p-0.5 transition-colors duration-200 ease-out-expo disabled:opacity-40",
        quiet ? "data-[state=checked]:bg-foreground/35" : "data-[state=checked]:bg-primary",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className={cn("block size-5 rounded-full transition-[transform,background-color] duration-200 ease-out-expo data-[state=checked]:translate-x-4", quiet ? "bg-muted-foreground data-[state=checked]:bg-foreground" : "bg-foreground data-[state=checked]:bg-primary-foreground")} />
    </SwitchPrimitive.Root>
  );
}
