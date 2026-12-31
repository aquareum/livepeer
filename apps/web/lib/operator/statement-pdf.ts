import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";

import type { Statement, StatementLine } from "@livepeer/api-client";
import PDFDocument from "pdfkit";

import { dayName, lastDay, money, monthName, statementNotes } from "@livepeer/console/statement-words";

const INK = "#18181b";
const QUIET = "#71717a";
const LINE = "#e4e4e7";
/** US Letter, in points. */
const PAGE = { width: 612, height: 792, side: 51, top: 50, bottom: 56 };
const WIDE = PAGE.width - PAGE.side * 2;
const ROW = 19;

/** Inter comes in a file for each group of letters, read as .woff because pdfkit fails on some letters in .woff2. A name is drawn from the first that has each of its letters. */
const LETTERS = ["latin", "latin-ext", "cyrillic", "greek", "vietnamese"] as const;
type Weight = 400 | 600;
interface Face {
  name: string;
  has: (letter: number) => boolean;
}

let files: Promise<Array<{ name: string; weight: Weight; data: Buffer }>> | null = null;
const fonts = () =>
  (files ??= Promise.all(
    ([400, 600] as const).flatMap((weight) =>
      LETTERS.map(async (letters) => ({ name: `${letters}-${weight}`, weight, data: await readFile(path.join(/* turbopackIgnore: true */ process.cwd(), "node_modules/@fontsource/inter/files", `inter-${letters}-${weight}-normal.woff`)) })),
    ),
  ).catch((cause: unknown) => {
    files = null;
    throw cause;
  }));

/** The instance's own mark where it is drawn with plain paths, which the one it ships with is. */
export interface StatementMark {
  width: number;
  height: number;
  paths: string[];
}

export function markOf(svg: string | null): StatementMark | null {
  if (!svg) return null;
  const [, width, height] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg) ?? [];
  const inside = svg.replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, "");
  const paths = [...inside.matchAll(/<path\b[^>]*\bd="([^"]+)"[^>]*?(?:\/>|>\s*<\/path>)/g)];
  const plain = inside.replace(/<path\b[^>]*?(?:\/>|>\s*<\/path>)/g, "").trim() === "" && !/transform=|stroke=|fill-rule=|opacity=/.test(inside);
  return width && height && plain && paths.length > 0 ? { width: Number(width), height: Number(height), paths: paths.map((one) => one[1] as string) } : null;
}

/** A month's statement on paper, for an accountant: always light, whatever theme the console is in. */
export async function statementPdf(it: Statement, instance: { name: string; mark: StatementMark | null }, now = new Date()): Promise<Buffer> {
  const loaded = await fonts();
  const [first] = loaded;
  if (!first) throw new Error("The statement's lettering is missing.");
  // Its own default is a font that it reads from beside itself, so it is given one.
  const doc = new PDFDocument({ size: "LETTER", margins: { top: PAGE.top, bottom: 0, left: PAGE.side, right: PAGE.side }, bufferPages: true, font: first.data as unknown as string, info: { Title: `${instance.name}, ${monthName(it.month)}`, Author: instance.name, CreationDate: now } });
  const done = new Promise<Buffer>((resolve, reject) => {
    const parts: Buffer[] = [];
    doc.on("data", (part: Buffer) => parts.push(part));
    doc.on("end", () => resolve(Buffer.concat(parts)));
    doc.on("error", reject);
  });
  const faces: Record<Weight, Face[]> = { 400: [], 600: [] };
  for (const { name, weight, data } of loaded) {
    doc.registerFont(name, data);
    doc.font(name);
    const { font } = (doc as unknown as { _font: { font: { hasGlyphForCodePoint: (letter: number) => boolean } } })._font;
    faces[weight].push({ name, has: (letter) => font.hasGlyphForCodePoint(letter) });
  }

  /** Text in stretches that one file can draw. A letter none of them has is a question mark. */
  const stretches = (text: string, weight: Weight): Array<{ face: string; text: string }> => {
    const out: Array<{ face: string; text: string }> = [];
    for (const letter of text) {
      const face = faces[weight].find(({ has }) => has(letter.codePointAt(0) as number));
      const drawn = { face: (face ?? (faces[weight][0] as Face)).name, text: face ? letter : "?" };
      const last = out.at(-1);
      if (last?.face === drawn.face) last.text += drawn.text;
      else out.push(drawn);
    }
    return out;
  };
  const widthOf = (text: string, size: number, weight: Weight) => stretches(text, weight).reduce((sum, part) => sum + doc.font(part.face).fontSize(size).widthOfString(part.text), 0);
  const fit = (text: string, size: number, weight: Weight, room: number): string => {
    if (widthOf(text, size, weight) <= room) return text;
    const letters = [...text];
    while (letters.length > 1 && widthOf(`${letters.join("")}…`, size, weight) > room) letters.pop();
    return `${letters.join("").trimEnd()}…`;
  };
  const write = (text: string, x: number, y: number, { size = 9, weight = 400, color = INK, right = false, room = WIDE }: { size?: number; weight?: Weight; color?: string; right?: boolean; room?: number } = {}) => {
    const words = fit(text, size, weight, room);
    let at = right ? x - widthOf(words, size, weight) : x;
    for (const part of stretches(words, weight)) {
      doc.font(part.face).fontSize(size).fillColor(color).text(part.text, at, y, { lineBreak: false });
      at += doc.widthOfString(part.text);
    }
  };
  const rule = (x: number, y: number, width: number, color = LINE) => doc.moveTo(x, y).lineTo(x + width, y).lineWidth(0.6).strokeColor(color).stroke();

  const RIGHT = PAGE.side + WIDE;
  if (instance.mark) {
    const { width, height, paths } = instance.mark;
    const scale = Math.min(12 / height, 160 / width);
    doc.save().translate(PAGE.side, PAGE.top).scale(scale);
    for (const one of paths) doc.path(one).fill(INK);
    doc.restore();
  } else write(instance.name, PAGE.side, PAGE.top - 1, { size: 12, weight: 600, room: 300 });
  write(`Statement ${it.month}`, RIGHT, PAGE.top - 1, { color: QUIET, right: true });
  write(`Made ${dayName(now.toISOString())}, ${now.getUTCFullYear()}`, RIGHT, PAGE.top + 13, { color: QUIET, right: true });

  const year = it.month.slice(0, 4);
  write(monthName(it.month), PAGE.side, 100, { size: 20, weight: 600 });
  write(`${dayName(it.starts_at)} to ${new Date(lastDay(it, now)).getUTCDate()}, ${year}, in UTC. All amounts in US dollars.`, PAGE.side, 126, { color: QUIET });

  let y = 158;
  const heading = (text: string, x = PAGE.side) => write(text, x, y, { size: 10, weight: 600 });
  const sums: Array<[string, string]> = [
    ...(it.start_cents === null ? [] : [[`Balance on ${dayName(it.starts_at)}`, money(it.start_cents)] as [string, string]]),
    ...(it.added_cents === null ? [] : [["Money added", money(it.added_cents)] as [string, string]]),
    [`Spent on ${it.jobs.toLocaleString("en-US")} ${it.jobs === 1 ? "job" : "jobs"}`, it.start_cents === null ? money(it.spent_cents) : money(-it.spent_cents)],
  ];
  heading("Summary");
  y += 19;
  for (const [name, value] of sums) {
    write(name, PAGE.side, y);
    write(value, RIGHT, y, { right: true });
    y += ROW;
    rule(PAGE.side, y - 5, WIDE, it.left_cents !== null && name === sums.at(-1)?.[0] ? INK : LINE);
  }
  if (it.left_cents !== null) {
    write(`Balance on ${dayName(lastDay(it, now))}`, PAGE.side, y + 1, { weight: 600 });
    write(money(it.left_cents), RIGHT, y + 1, { weight: 600, right: true });
    y += ROW;
  }

  const FOOT = PAGE.height - PAGE.bottom;
  const notes = [...statementNotes(it), `This is a record of what ${instance.name} spent. It is not a tax invoice or a receipt.`];
  const LAST = FOOT - notes.length * 13 - 22;
  const newPage = () => {
    doc.addPage();
    write(`${instance.name}, ${monthName(it.month)}`, PAGE.side, PAGE.top - 1, { color: QUIET, room: 300 });
    y = PAGE.top + 30;
  };

  if (it.added_cents !== null) {
    y += 15;
    heading("Money added");
    y += 18;
    if (it.additions.length === 0) {
      write("Nothing was added this month.", PAGE.side, y, { color: QUIET });
      y += ROW;
    } else {
      const head = () => {
        write("Date", PAGE.side, y, { color: QUIET });
        write("Paid with", PAGE.side + 200, y, { color: QUIET });
        write("Amount", RIGHT, y, { color: QUIET, right: true });
        y += ROW;
        rule(PAGE.side, y - 5, WIDE);
      };
      head();
      for (const { at, eth, cents } of it.additions) {
        if (y > LAST - ROW) {
          newPage();
          head();
        }
        write(dayName(at), PAGE.side, y);
        write(eth ? `${eth} ETH` : "Not recorded", PAGE.side + 200, y, eth ? {} : { color: QUIET });
        write(money(cents), RIGHT, y, { right: true });
        y += ROW;
        rule(PAGE.side, y - 5, WIDE);
      }
    }
  }

  /** The two lists side by side, going on together over as many pages as the longer one needs. */
  const half = (WIDE - 30) / 2;
  const lists: Array<{ x: number; title: string; head: string; lines: Array<StatementLine & { total?: true }> }> = [
    { x: PAGE.side, title: "Spent by model", head: "Model", lines: it.by_model },
    { x: PAGE.side + half + 30, title: "Spent by person or key", head: "Person or key", lines: it.by_account },
  ].map((list) => ({ ...list, lines: [...list.lines, { id: "total", name: "Total", jobs: it.jobs, cents: it.spent_cents, total: true as const }] }));
  y += 15;
  if (y > LAST - ROW * 4) newPage();
  const line = ({ x }: { x: number }, name: string, jobs: string, spent: string, style: { weight?: Weight; color?: string } = {}) => {
    write(name, x, y, { ...style, room: half - 88 });
    write(jobs, x + half - 58, y, { ...style, right: true });
    write(spent, x + half, y, { ...style, right: true });
  };
  const longest = Math.max(...lists.map(({ lines }) => lines.length));
  const top = (from: number) => {
    const going = lists.filter(({ lines }) => lines.length > from);
    for (const list of going) heading(list.title, list.x);
    y += 18;
    for (const list of going) {
      line(list, list.head, "Jobs", "Spent", { color: QUIET });
      rule(list.x, y + ROW - 5, half);
    }
    y += ROW;
  };
  top(0);
  for (let index = 0; index < longest; index += 1) {
    if (y > LAST - ROW) {
      newPage();
      top(index);
    }
    for (const list of lists) {
      const row = list.lines[index];
      if (!row) continue;
      line(list, row.name, row.jobs.toLocaleString("en-US"), money(row.cents), row.total ? { weight: 600 } : {});
      if (!row.total) rule(list.x, y + ROW - 5, half);
    }
    y += ROW;
  }

  const { start, count } = doc.bufferedPageRange();
  for (let page = start; page < start + count; page += 1) {
    doc.switchToPage(page);
    if (count > 1) write(`${page - start + 1} of ${count}`, RIGHT, FOOT + 14, { size: 8, color: QUIET, right: true });
    if (page !== start + count - 1) continue;
    rule(PAGE.side, FOOT - notes.length * 13 - 9, WIDE);
    notes.forEach((note, index) => write(note, PAGE.side, FOOT - (notes.length - index) * 13, { size: 8, color: QUIET }));
  }
  doc.end();
  return done;
}
