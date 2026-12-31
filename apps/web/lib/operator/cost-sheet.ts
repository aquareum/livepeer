import { csvRows, csvStart, type CostRow, type CsvColumn } from "@livepeer/api-client";
import { COSTS_VIEWS, type CostsBy } from "@livepeer/console";

/** A line of Costs, or an account whose costs couldn't be read, which is there with no figures rather than left out. */
type Line = CostRow | { id: string; name: string; unread: true };

const figure = (read: (row: CostRow) => number | null) => (line: Line) => ("unread" in line ? null : read(line));

/** The columns of Costs, in the page's order. One more is one more line here. */
const columns = ({ by, named, selling, from, to, unread }: { by: CostsBy; /** Whether an app named any of them. */ named: boolean; selling: boolean; from: string; to: string; unread: boolean }): CsvColumn<Line>[] => [
  { header: COSTS_VIEWS[by].header, cell: (line) => line.name },
  ...(named ? [{ header: "Shared key", cell: (line: Line) => ("through" in line ? (line.through?.app ?? null) : null) }] : []),
  { header: "Jobs", cell: figure((row) => row.jobs) },
  ...(selling ? [{ header: "Estimated revenue (USD)", cell: figure((row) => row.revenue) }] : []),
  { header: selling ? "Network cost (USD)" : "Spent (USD)", cell: figure((row) => row.spent) },
  { header: "On failed jobs (USD)", cell: figure((row) => row.failed) },
  ...(selling ? [{ header: "Estimated margin (USD)", cell: figure((row) => row.margin) }] : []),
  // On every line, so the files of several periods can be put under one another.
  { header: "From", cell: () => from },
  { header: "To", cell: () => to },
  { header: by === "model" ? "Model ID" : "Account ID", cell: (line) => ("through" in line && line.through ? null : line.id) },
  ...(unread ? [{ header: "Note", cell: (line: Line) => ("unread" in line ? "Costs couldn't be read" : null) }] : []),
];

/** One view of Costs over a period, as a spreadsheet. `from` and `to` are its first and last days. */
export async function* costSheet({ rows, unread, ...how }: { rows: ReadonlyArray<CostRow>; unread: ReadonlyArray<{ id: string; name: string }>; by: CostsBy; selling: boolean; from: string; to: string }): AsyncGenerator<string> {
  const sheet = columns({ ...how, named: rows.some((row) => row.through), unread: unread.length > 0 });
  yield csvStart(sheet) + csvRows(sheet, [...rows, ...unread.map((account) => ({ ...account, unread: true as const }))]);
}
