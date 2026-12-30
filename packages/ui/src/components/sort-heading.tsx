"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "../lib/cn";
import type { Sorting } from "../lib/sorting";

export interface SortHeadingProps {
  /** The column's key. */
  name: string;
  sorting: Sorting | null;
  onSort: () => void;
  align?: "left" | "right" | undefined;
  className?: string;
  children: ReactNode;
}

/**
 * A column's name that sorts the table by it. The arrow is on the side away from the column's edge and takes no room, so the
 * name stays in line with what is under it and nothing moves when it comes.
 */
export function SortHeading({ name, sorting, onSort, align = "left", className, children }: SortHeadingProps) {
  const active = sorting?.key === name;
  const Arrow = active && !sorting.descending ? ArrowUp : ArrowDown;
  return (
    <th scope="col" aria-sort={active ? (sorting.descending ? "descending" : "ascending") : undefined} className={className}>
      <button type="button" onClick={onSort} className={cn("group relative inline-flex h-9 items-center transition-colors duration-150 [font:inherit] [letter-spacing:inherit] [text-transform:inherit] hover:text-foreground", active && "text-foreground")}>
        {children}
        <Arrow
          aria-hidden
          strokeWidth={2}
          className={cn("absolute top-1/2 size-3 -translate-y-1/2 transition-opacity duration-150", align === "right" ? "-left-3.5" : "-right-3.5", active ? "opacity-100" : "opacity-0 group-hover:opacity-50 group-focus-visible:opacity-50")}
        />
      </button>
    </th>
  );
}
