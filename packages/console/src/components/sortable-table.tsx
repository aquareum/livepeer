"use client";

import { cn, pressed, SortHeading, sortRows, type Sorting, type SortValue } from "@livepeer/ui";
import { useState, type ReactNode } from "react";

import type { Column } from "./table";

interface DrawnColumn extends Omit<Column<never>, "cell" | "sort"> {
  sorts: boolean;
}

interface DrawnRow {
  id: string;
  /** By the column's key. */
  cells: Readonly<Record<string, ReactNode>>;
  values: Readonly<Record<string, SortValue>>;
}

export interface SortableTableProps {
  columns: ReadonlyArray<DrawnColumn>;
  rows: ReadonlyArray<DrawnRow>;
  caption: string;
  sorted: Sorting | null;
  first: number | undefined;
}

/** A table whose cells are drawn already, in the order of the column someone pressed. Use `Table`, which draws them. */
export function SortableTable({ columns, rows, caption, sorted, first }: SortableTableProps) {
  const [sorting, setSorting] = useState(sorted);
  // A column can go while the page stays, and the rows are then in the order they came.
  const by = sorting && columns.some((column) => column.key === sorting.key && column.sorts) ? sorting : null;
  const shown = (by ? sortRows(rows, (row) => row.values[by.key], by.descending) : rows).slice(0, first);
  return (
    <div className="overflow-x-auto rounded-card border border-hairline bg-card">
      <table className="w-full border-collapse text-[13px] leading-[18px]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-hairline text-left text-[12px] text-subtle-foreground">
            {columns.map((column) => {
              const className = cn("h-9 whitespace-nowrap px-3 font-medium first:pl-4 last:pr-4", column.align === "right" && "text-right", column.wide && "hidden md:table-cell");
              return column.sorts ? (
                <SortHeading key={column.key} name={column.key} sorting={by} align={column.align} className={className} onSort={() => setSorting(pressed(by, column.key, rows.map((row) => row.values[column.key])))}>
                  {column.header}
                </SortHeading>
              ) : (
                <th key={column.key} scope="col" className={className}>{column.header}</th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-hairline">
          {shown.map((row) => (
            <tr key={row.id} className="transition-colors duration-150 hover:bg-hover">
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={cn(
                    // The height keeps one-line rows dense; the padding is what a two-line cell gets to breathe.
                    "h-10 px-3 py-2 align-middle first:pl-4 last:pr-4",
                    column.align === "right" && "text-right",
                    column.mono && "whitespace-nowrap tabular-nums text-muted-foreground",
                    column.code && "whitespace-nowrap font-mono text-[12px] text-muted-foreground",
                    column.wide && "hidden md:table-cell",
                  )}
                >
                  {row.cells[column.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
