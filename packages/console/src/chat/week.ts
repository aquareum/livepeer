import type { Makes } from "@livepeer/api-client/makes";

/** One job as the chat draws it: a square in the last seven days. */
export interface WeekJob {
  id: string;
  /** When it was asked for, in milliseconds. */
  at: number;
  makes: Makes;
  state: "succeeded" | "failed" | "running" | "waiting" | "cancelled";
  /** The model, as the console names it. */
  model: string;
  who: string;
}

export interface Week {
  /** Midnight at the start of each day, where the reader is, and then the end of today. */
  days: number[];
  /** Oldest first. */
  jobs: WeekJob[];
  /** Whoever spent the most in it, by the name the jobs carry. Null when nothing was spent. */
  top: string | null;
}

/** What a question is about, so its squares can be lit before it is asked. */
export type Lit = "failed" | "top" | "now" | "video" | "image" | null;

export const isLit = (job: WeekJob, lit: Lit, top: string | null): boolean =>
  lit === "failed" ? job.state === "failed" : lit === "top" ? job.who === top : lit === "now" ? job.state === "running" || job.state === "waiting" : lit === "video" || lit === "image" ? job.makes === lit : true;

export interface Square {
  job: WeekJob;
  column: number;
  /** From the ground up. */
  row: number;
}

/** Each job on top of the ones before it, in the column its time falls in. */
export function stack(week: Pick<Week, "days" | "jobs">, columns: number): Square[] {
  const from = week.days[0] ?? 0;
  const to = week.days.at(-1) ?? 1;
  const heights = new Array<number>(columns).fill(0);
  return week.jobs.flatMap((job) => {
    if (job.at < from || job.at >= to) return [];
    const column = Math.min(columns - 1, Math.floor(((job.at - from) / (to - from)) * columns));
    const row = heights[column] ?? 0;
    heights[column] = row + 1;
    return [{ job, column, row }];
  });
}

/** From the largest square to the smallest: the first whose tallest column fits. A quiet week is drawn large, a busy one small. */
const PITCHES = [36, 28, 22, 18, 15, 12, 10, 8, 6] as const;

export function fit(week: Pick<Week, "days" | "jobs">, width: number, height: number): { pitch: number; columns: number; squares: Square[] } {
  let best = { pitch: PITCHES[0] as number, columns: 1, squares: [] as Square[] };
  for (const pitch of PITCHES) {
    const columns = Math.max(7, Math.floor(width / pitch));
    const squares = stack(week, columns);
    best = { pitch, columns, squares };
    if (squares.every(({ row }) => (row + 1) * pitch <= height)) break;
  }
  return best;
}

/** Today in a line: "42 jobs today, 2 failed, 1 running". */
export function todayWords(week: Week): string {
  const start = week.days.at(-2) ?? 0;
  const today = week.jobs.filter(({ at }) => at >= start);
  if (today.length === 0) return "Nothing has run yet today.";
  const count = (state: WeekJob["state"]) => today.filter((job) => job.state === state).length;
  const parts = [`${today.length} ${today.length === 1 ? "job" : "jobs"} today`, ...(count("failed") ? [`${count("failed")} failed`] : []), ...(count("running") ? [`${count("running")} running now`] : [])];
  return `${parts.join(", ")}.`;
}
