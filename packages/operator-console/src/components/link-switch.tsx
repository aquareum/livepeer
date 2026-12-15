import { cn } from "@livepeer/ui";
import type { ComponentType, ReactNode } from "react";

type SwitchLink = ComponentType<{ href: string; className?: string; children: ReactNode; "aria-current"?: "page" | undefined }>;

/** A choice of views, as links, so each can be kept and come back to. */
export function LinkSwitch<T extends string>({ name, value, options, Link }: { name: string; value: T; options: ReadonlyArray<{ value: T; label: string; href: string }>; Link: SwitchLink }) {
  return (
    <nav aria-label={name} className="inline-flex h-8 items-center rounded-full bg-secondary p-0.5">
      {options.map((option) => (
        <Link
          key={option.value}
          href={option.href}
          aria-current={option.value === value ? "page" : undefined}
          className={cn("inline-flex h-7 items-center whitespace-nowrap rounded-full px-3 text-[12px] font-medium transition-colors", option.value === value ? "bg-panel text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
        >
          {option.label}
        </Link>
      ))}
    </nav>
  );
}
