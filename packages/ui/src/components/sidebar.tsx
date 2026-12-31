"use client";

import { PanelLeft } from "lucide-react";
import { useCallback, useState, type ReactNode } from "react";

import { cn } from "../lib/cn";
import { SIDEBAR, SIDEBAR_COOKIE } from "../lib/sidebar";
import { useHouseBrand } from "./creature";
import { BrandSymbol, type Brand } from "./logo";
import { Tooltip } from "./tooltip";

/** Whether the sidebar is open, kept for the next page and for the other product. The server reads the cookie, so the first paint is right. */
export function useSidebar(initialOpen: boolean): { open: boolean; toggle: () => void } {
  const [open, setOpen] = useState(initialOpen);
  const toggle = useCallback(() => {
    setOpen((current) => {
      const next = !current;
      document.cookie = `${SIDEBAR_COOKIE}=${next ? "open" : "closed"}; path=/; max-age=31536000; samesite=lax`;
      return next;
    });
  }, []);
  return { open, toggle };
}

/**
 * The sidebar, open or down to its icons. Both are one layout: only its edge moves. Every icon stays where it is, the
 * words fade as the edge passes over them, and nothing changes places.
 */
export function Sidebar({ label, open, children }: { label: string; open: boolean; children: ReactNode }) {
  return (
    <nav aria-label={label} data-open={open || undefined} className={cn("group/side hidden h-dvh shrink-0 flex-col overflow-hidden md:flex", SIDEBAR.width, SIDEBAR.inset)}>
      {children}
    </nav>
  );
}

/**
 * The logo and the button that closes the sidebar. The button rides on the sidebar's edge, so closing carries it onto
 * the mark; there it is out of sight until the mark is pointed at, and opens the sidebar again.
 */
export function SidebarHeader({ brand, open, onToggle, children }: { brand?: Brand; open: boolean; onToggle: () => void; /** The logo, as a link home. */ children: ReactNode }) {
  const house = useHouseBrand();
  const says = open ? "Close sidebar" : "Open sidebar";
  return (
    // Set down from the edge, so the logo's middle is on one line with the page's title.
    <div className="relative mb-3 mt-3 h-8 shrink-0">
      {/* Closed, Livepeer's logo is cut after its creature, which is its first part. Another brand's gives way to its symbol. */}
      <div className="transition-opacity duration-150 not-group-data-open/side:delay-75 group-has-[[data-sidebar-toggle]:hover]/side:not-group-data-open/side:opacity-0 group-has-[[data-sidebar-toggle]:focus-visible]/side:not-group-data-open/side:opacity-0">
        <div inert={!open} className={cn("absolute inset-y-0 left-0 right-9 min-w-7 overflow-hidden", !house && SIDEBAR.words)}>{children}</div>
        {house ? null : (
          <span aria-hidden className="absolute inset-y-0 left-0 flex w-9 items-center justify-center opacity-100 transition-opacity duration-200 group-data-open/side:opacity-0">
            <BrandSymbol {...(brand ? { brand } : {})} className="h-6 w-auto" />
          </span>
        )}
      </div>
      <Tooltip side="right" content={open ? null : says}>
        <button
          type="button"
          data-sidebar-toggle
          onClick={onToggle}
          aria-label={says}
          aria-expanded={open}
          className="absolute right-0 top-0 flex h-8 w-9 items-center justify-center rounded-full text-muted-foreground outline-none transition-[background-color,color] duration-150 hover:bg-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <PanelLeft
            aria-hidden
            className={cn("size-4 transition-opacity duration-150", !open && "opacity-0 [button:hover>&]:opacity-100 [button:focus-visible>&]:opacity-100")}
            strokeWidth={1.75}
          />
        </button>
      </Tooltip>
    </div>
  );
}
