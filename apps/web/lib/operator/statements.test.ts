import { inflateSync } from "node:zlib";

import { createApiClient, createMockProvider, createOperatorClient, type Statement } from "@livepeer/api-client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { markOf, statementPdf } from "./statement-pdf";
import { statementSheet } from "./statement-sheet";
import { listStatements, readStatement } from "./statements";

const now = new Date("2026-12-31T04:00:00Z");
const client = createOperatorClient({ env: { MOCK_ONLY: "1" }, provider: createMockProvider(), pricing: { creditsPerUsd: 100, default: 1.3 } });
const sum = (lines: ReadonlyArray<{ cents: number }>) => lines.reduce((all, { cents }) => all + cents, 0);
const read = async (month: string) => (await readStatement(client, month, now))?.data as Statement;

beforeAll(() => {
  vi.stubEnv("MOCK_ONLY", "1");
  // pdfkit's lettering is read from where the app runs.
  vi.spyOn(process, "cwd").mockReturnValue(new URL("../..", import.meta.url).pathname);
});
afterAll(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("monthly statements", () => {
  it("lists the months there have been, each starting with what the last one ended with", async () => {
    const { data: months, earlier } = await listStatements(client, 12, now);
    expect([months[0]?.month, months.at(-1)?.month, earlier]).toEqual(["2026-12", "2026-08", false]);
    expect(months.map(({ open }) => open)).toEqual([true, false, false, false, false]);
    months.forEach((month, index) => {
      expect((month.start_cents ?? NaN) + (month.added_cents ?? NaN) - month.spent_cents).toBe(month.left_cents);
      if (months[index + 1]) expect(month.start_cents).toBe(months[index + 1]?.left_cents);
    });
    expect((await listStatements(client, 2, now)).earlier).toBe(true);
    // Far enough on that the oldest month listed still has some before it, there is nothing further to ask for.
    expect((await listStatements(client, 500, new Date("2036-08-31T00:00:00Z"))).earlier).toBe(false);
  });

  it("has a month's figures as the list does, and every list adds up to them", async () => {
    const { data: months } = await listStatements(client, 12, now);
    for (const { month, spent_cents: spent, added_cents: added, jobs } of months) {
      const one = await read(month);
      expect(one).toMatchObject({ spent_cents: spent, added_cents: added, jobs });
      expect([sum(one.by_model), sum(one.by_account), sum(one.additions)]).toEqual([spent, spent, added]);
    }
  });

  it("leaves a month that has ended as it was while more is run", async () => {
    const before = await read("2026-11");
    const run = await createApiClient({ env: { MOCK_ONLY: "1" }, user: { id: "usr_later", name: "Rae" }, provider: createMockProvider() }).createGeneration({ kind: "image", prompt: "A quiet harbor", app: "text-to-image", aspect: "1:1", duration_seconds: null, resolution: null }).catch((cause: unknown) => cause);
    expect(run).not.toBeInstanceOf(Error);
    expect(await read("2026-11")).toEqual(before);
  });

  it("has none for a month that hasn't come, or for what isn't one", async () => {
    for (const month of ["2027-01", "2026-13", "november", "2026-11-01"]) expect(await readStatement(client, month, now)).toBeNull();
  });
});

describe("a statement's files", () => {
  it("puts the page's figures in a spreadsheet, with a name that can't run as a formula", async () => {
    const statement = await read("2026-11");
    statement.by_account[0]!.name = "=1+1";
    let file = "";
    for await (const part of statementSheet(statement)) file += part;
    const lines = file.replace("\uFEFF", "").trimEnd().split("\r\n");
    expect(lines[0]).toBe("Month,Section,Name,Jobs,Amount (USD),Paid with (ETH)");
    expect(lines).toContain(`2026-11,Summary,Balance at the end,,${statement.left_cents! / 100},`);
    expect(lines).toContain("2026-11,Money added,2026-11-04,,500,0.25");
    expect(lines.some((line) => line.startsWith("2026-11,Spent by person or key,'=1+1,"))).toBe(true);
  });

  it("leaves out of the spreadsheet what wasn't recorded yet, rather than saying it was nothing", async () => {
    let file = "";
    for await (const part of statementSheet({ ...(await read("2026-11")), start_cents: null, added_cents: null, left_cents: null, additions: [] })) file += part;
    expect(file).not.toMatch(/Balance|Money added/);
  });

  it("draws a PDF whatever letters a name has, over as many pages as it needs", async () => {
    const statement = await read("2026-11");
    const names = ["Łukasz Żółć", "Дмитрий", "Ελένη", "Nguyễn Thị Hạnh", "北京", "🎬", "a".repeat(200)];
    const lines = Array.from({ length: 90 }, (_, index) => ({ id: `u${index}`, name: names[index % names.length] as string, jobs: 1, cents: 1 }));
    const file = await statementPdf({ ...statement, by_account: lines }, { name: "Ósprey", mark: null }, now);
    expect(file.subarray(0, 5).toString()).toBe("%PDF-");
    expect(file.toString("latin1").match(/\/Type \/Page\b/g)?.length).toBeGreaterThan(2);
  });

  it("draws a wordmark made of plain paths, and leaves any other to the name", async () => {
    const mark = markOf('<svg viewBox="0 0 10 5"><path d="M0 0h10v5H0z"/></svg>');
    expect(mark).toEqual({ width: 10, height: 5, paths: ["M0 0h10v5H0z"] });
    expect(markOf('<svg viewBox="0 0 10 5"><g transform="scale(2)"><path d="M0 0h1"/></g></svg>')).toBeNull();
    const file = await statementPdf(await read("2026-11"), { name: "Test", mark }, now);
    const drawn = [...file.toString("latin1").matchAll(/stream\n([\s\S]*?)\nendstream/g)].some(([, body]) => {
      try {
        return inflateSync(Buffer.from(body as string, "latin1")).toString("latin1").includes("10 0 l");
      } catch {
        return false;
      }
    });
    expect(drawn).toBe(true);
  });
});
