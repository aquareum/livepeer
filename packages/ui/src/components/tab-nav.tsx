"use client";

import { useLayoutEffect, useRef, type ComponentType, type ReactNode } from "react";

import { cn } from "../lib/cn";

export interface TabLink {
  href: string;
  label: string;
}

/** Section tabs that are links, so each tab is a route. Where they don't all fit, the open one is brought into sight. */
export function TabNav({ tabs, current, Link, label }: {
  tabs: ReadonlyArray<TabLink>;
  current: string;
  Link: ComponentType<{ href: string; className?: string; children: ReactNode; "aria-current"?: "page" | undefined }>;
  label: string;
}) {
  const row = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const nav = row.current;
    const open = nav?.querySelector<HTMLElement>("[aria-current=page]");
    if (!nav || !open) return;
    // The row alone is moved, never the page.
    const { left, right } = nav.getBoundingClientRect();
    const tab = open.getBoundingClientRect();
    if (tab.right > right || tab.left < left) nav.scrollLeft += tab.left - left - (nav.clientWidth - tab.width) / 2;
  }, [current]);
  return (
    <nav ref={row} aria-label={label} className="scrollbar-none -mx-1 flex gap-1 overflow-x-auto px-1">
      {tabs.map((tab) => {
        const active = tab.href === current;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-9 shrink-0 items-center rounded-full px-3.5 text-body font-medium transition-colors duration-200",
              active ? "bg-active text-foreground" : "text-muted-foreground hover:bg-hover hover:text-foreground",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
