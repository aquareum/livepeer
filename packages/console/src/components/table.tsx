import type { Sorting, SortValue } from "@livepeer/ui";
import type { ReactNode } from "react";

import { SortableTable } from "./sortable-table";
import { Nothing } from "./nothing";

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  align?: "left" | "right";
  /** Figures of one width, for amounts and times, so a column lines up. */
  mono?: boolean;
  /** Geist Mono, for ids and what a machine calls something. */
  code?: boolean;
  /** Hidden below the medium breakpoint. */
  wide?: boolean;
  /** What pressing the column's name orders the rows by: words, or an amount or a time as a number. Without it the name can't be pressed. */
  sort?: (row: T) => SortValue;
}

export interface TableProps<T> {
  columns: ReadonlyArray<Column<T>>;
  rows: ReadonlyArray<T>;
  rowKey: (row: T) => string;
  caption: string;
  empty: ReactNode;
  /** Nothing is what someone wants to see here. */
  calm?: boolean;
  /** The order the rows come in, where it is one of the columns'. */
  sorted?: Sorting;
  /** How many of the rows to show, once they are in order. All of them unless said. */
  first?: number | undefined;
}

/**
 * The console's table: dense, hairline-divided, set into a card. Same tokens as the user app. The cells are drawn here, since a
 * page on the server can't hand a function to the browser, and `SortableTable` puts them in order.
 */
export function Table<T>({ columns, rows, rowKey, caption, empty, calm = false, sorted, first }: TableProps<T>) {
  if (rows.length === 0) {
    return <Nothing ahead={!calm}>{empty}</Nothing>;
  }
  return (
    <SortableTable
      caption={caption}
      sorted={sorted ?? null}
      first={first}
      columns={columns.map(({ cell: _cell, sort, ...column }) => ({ ...column, sorts: sort !== undefined }))}
      rows={rows.map((row) => ({
        id: rowKey(row),
        cells: Object.fromEntries(columns.map((column) => [column.key, column.cell(row)])),
        values: Object.fromEntries(columns.flatMap((column) => (column.sort ? [[column.key, column.sort(row)]] : []))),
      }))}
    />
  );
}
