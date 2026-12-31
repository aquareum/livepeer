import { clockIn, dateIn, hereZone, isTimeZone } from "@livepeer/api-client";

/** A time as spreadsheets read one, by the clock of a time zone: "2026-12-30 17:04". The zone is in the column's heading. */
export function timeCell(at: string | null, zone: string): string | null {
  if (!at) return null;
  const moment = new Date(at);
  const { hour, minute } = clockIn(zone, moment);
  return `${dateIn(zone, moment)} ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** What a file is called: what is in it, then the days it covers, or the day it was made when it goes back to the start. */
export function sheetName(what: string, zone: string, { from, until }: { from?: string | undefined; until?: string | undefined } = {}, now = new Date()): string {
  // Up to a moment, so the last day is the one just before it.
  const last = dateIn(zone, until ? new Date(Date.parse(until) - 1) : now);
  const first = from ? dateIn(zone, new Date(from)) : null;
  return `${what}-${first && first !== last ? `${first}-to-${last}` : last}.csv`;
}

/**
 * A spreadsheet sent as it is written. Nothing is read before it is asked for, so whoever stops the download stops the
 * reading. One that can't be finished breaks off, which a browser knows is not the whole file.
 */
export function sheetResponse(name: string, parts: AsyncGenerator<string>): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await parts.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(value));
    },
    async cancel() {
      await parts.return(undefined);
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}

/** An address's search as a page is given it, one value as itself and several as a list, so that both read the same choices from it. */
export const searchOf = (params: URLSearchParams): Record<string, string | string[]> =>
  Object.fromEntries([...new Set(params.keys())].map((name) => {
    const values = params.getAll(name);
    return [name, values.length === 1 ? (values[0] as string) : values];
  }));

/** The time zone a file is written in: the one its reader's browser asked for it with, or else the one it said before. */
export const zoneOf = (params: URLSearchParams, said: string | undefined): string => {
  const asked = params.get("zone");
  return asked && isTimeZone(asked) ? asked : (said ?? hereZone());
};
