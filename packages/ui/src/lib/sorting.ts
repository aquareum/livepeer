/** What a row is ordered by: words, or an amount or a time as a number. Nothing at all goes last, whichever way round. */
export type SortValue = string | number | null | undefined;

export interface Sorting {
  /** The column's. */
  key: string;
  descending: boolean;
}

/** How words are compared: "clip 2" comes before "Clip 10". One language for all, so a server and a browser agree. */
const WORDS = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

const isBlank = (value: SortValue): value is null | undefined | "" => value === null || value === undefined || value === "" || Number.isNaN(value);

/** The rows in order. Those that are equal keep the order they came in. */
export function sortRows<T>(rows: ReadonlyArray<T>, valueOf: (row: T) => SortValue, descending: boolean): T[] {
  const way = descending ? -1 : 1;
  return rows
    .map((row) => ({ row, value: valueOf(row) }))
    .sort(({ value: a }, { value: b }) => {
      if (isBlank(a) || isBlank(b)) return Number(isBlank(a)) - Number(isBlank(b));
      return way * (typeof a === "number" && typeof b === "number" ? a - b : WORDS.compare(String(a), String(b)));
    })
    .map(({ row }) => row);
}

/** What pressing a column's name does: the other way round if it is sorted by already, else the most or newest first, and words from A. */
export function pressed(current: Sorting | null, key: string, values: ReadonlyArray<SortValue>): Sorting {
  if (current?.key === key) return { key, descending: !current.descending };
  return { key, descending: typeof values.find((value) => !isBlank(value)) === "number" };
}
