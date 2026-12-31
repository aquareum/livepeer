import { csvRows, csvStart, type CsvColumn, type Statement } from "@livepeer/api-client";

interface Line {
  section: string;
  name: string;
  jobs?: number;
  cents: number;
  eth?: string | null;
}

const columns = (month: string): CsvColumn<Line>[] => [
  // On every line, so the files of several months can be put under one another.
  { header: "Month", cell: () => month },
  { header: "Section", cell: (line) => line.section },
  { header: "Name", cell: (line) => line.name },
  { header: "Jobs", cell: (line) => line.jobs ?? null },
  { header: "Amount (USD)", cell: (line) => line.cents / 100 },
  { header: "Paid with (ETH)", cell: (line) => (line.eth ? Number(line.eth) : null) },
];

/** A month's statement as a spreadsheet: the same figures as the page and the PDF. What isn't known has no line. */
export async function* statementSheet(it: Statement): AsyncGenerator<string> {
  const summary = (name: string, cents: number | null, jobs?: number): Line[] => (cents === null ? [] : [{ section: "Summary", name, cents, ...(jobs === undefined ? {} : { jobs }) }]);
  const lines: Line[] = [
    ...summary("Balance at the start", it.start_cents),
    ...summary("Money added", it.added_cents),
    ...summary("Spent", it.spent_cents, it.jobs),
    ...summary("Balance at the end", it.left_cents),
    ...summary("Spent on failed jobs, counted in Spent", it.failed.cents, it.failed.jobs),
    ...it.additions.map(({ at, cents, eth }) => ({ section: "Money added", name: at.slice(0, 10), cents, eth })),
    ...it.by_model.map(({ name, jobs, cents }) => ({ section: "Spent by model", name, jobs, cents })),
    ...it.by_account.map(({ name, jobs, cents }) => ({ section: "Spent by person or key", name, jobs, cents })),
  ];
  const sheet = columns(it.month);
  yield csvStart(sheet) + csvRows(sheet, lines);
}
