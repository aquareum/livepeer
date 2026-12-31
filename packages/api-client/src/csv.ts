/** What a cell holds. Null leaves it empty. */
export type CsvCell = string | number | null;

/** A column of a spreadsheet: its heading, and what a row has in it. */
export interface CsvColumn<Row> {
  header: string;
  cell: (row: Row) => CsvCell;
}

/** Excel reads a file as UTF-8 only when it opens with this mark, and garbles accented names without it. */
const UTF8_MARK = "\uFEFF";

/**
 * Text a spreadsheet would run as a formula. Names and ids come from outside the instance, so one could be made to do
 * that. An apostrophe in front has it read as text.
 */
const RUNS = /^[\s]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]|^[\t\r\n]/;

/** Money can be a millionth of a dollar, which `String` writes as 1e-6. */
const plain = (value: number): string => (Number.isInteger(value) ? String(value) : value.toFixed(9).replace(/\.?0+$/, ""));

function written(cell: CsvCell): string {
  if (cell === null) return "";
  if (typeof cell === "number") return Number.isFinite(cell) ? plain(cell) : "";
  const safe = RUNS.test(cell) ? `'${cell}` : cell;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

const line = (cells: ReadonlyArray<CsvCell>): string => `${cells.map(written).join(",")}\r\n`;

/** The top of a file: what every spreadsheet needs first, and the headings. */
export const csvStart = <Row>(columns: ReadonlyArray<CsvColumn<Row>>): string => UTF8_MARK + line(columns.map(({ header }) => header));

/** Some rows of a file, to go under its top. A long file is written some rows at a time. */
export const csvRows = <Row>(columns: ReadonlyArray<CsvColumn<Row>>, rows: ReadonlyArray<Row>): string => rows.map((row) => line(columns.map(({ cell }) => cell(row)))).join("");
