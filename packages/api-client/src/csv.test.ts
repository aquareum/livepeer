import { describe, expect, it } from "vitest";

import { csvRows, csvStart, type CsvColumn } from "./index";

const columns: CsvColumn<{ name: string; spent: number | null }>[] = [
  { header: "Name", cell: (row) => row.name },
  { header: "Spent (USD)", cell: (row) => row.spent },
];
const written = (name: string, spent: number | null = 1) => csvRows(columns, [{ name, spent }]);

describe("a spreadsheet", () => {
  it("opens with the mark Excel needs, then the headings", () => {
    expect(csvStart(columns)).toBe("\uFEFFName,Spent (USD)\r\n");
  });

  it("quotes only what would break a line", () => {
    expect(written("Zoë")).toBe("Zoë,1\r\n");
    expect(written('Osprey, "the" team\nLtd')).toBe('"Osprey, ""the"" team\nLtd",1\r\n');
  });

  it("keeps text from running as a formula, and leaves numbers as numbers", () => {
    for (const name of ["=1+1", "+1", "-1", "@SUM(A1)", " =1", "\t=1", "＝1"]) expect(written(name)).toBe(`'${name},1\r\n`);
    expect(written("=HYPERLINK(\"https://x.example\",\"y\")")).toBe(`"'=HYPERLINK(""https://x.example"",""y"")",1\r\n`);
    expect(written("Ada", -1.5)).toBe("Ada,-1.5\r\n");
  });

  it("writes small money out in full, and leaves what isn't known empty", () => {
    expect(written("a", 0.000001)).toBe("a,0.000001\r\n");
    expect(written("a", 0.1 + 0.2)).toBe("a,0.3\r\n");
    expect(written("a", 1200)).toBe("a,1200\r\n");
    expect(written("a", null)).toBe("a,\r\n");
    expect(written("a", Number.NaN)).toBe("a,\r\n");
  });
});
