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

/**
 * Each job on top of the ones before it, in the column its time falls in. What would land `steep` or more above the
 * column beside it slides off like sand, within the same day, and none slides past the latest job.
 */
export function stack(week: Pick<Week, "days" | "jobs">, columns: number, steep = Infinity): Square[] {
  const from = week.days[0] ?? 0;
  const to = week.days.at(-1) ?? 1;
  const heights = new Array<number>(columns).fill(0);
  const columnOf = (at: number) => Math.min(columns - 1, Math.floor(((at - from) / (to - from)) * columns));
  const dayOf = (column: number) => Math.floor(((column + 0.5) / columns) * (week.days.length - 1));
  const latest = columnOf(Math.max(from, ...week.jobs.map(({ at }) => at).filter((at) => at < to)));
  const settle = (column: number): number => {
    const height = heights[column] ?? 0;
    const lower = [column - 1, column + 1].filter((next) => next >= 0 && next <= latest && dayOf(next) === dayOf(column) && height - (heights[next] ?? 0) >= steep);
    const [first, second] = lower;
    if (first === undefined) return column;
    return settle(second !== undefined && (heights[second] ?? 0) < (heights[first] ?? 0) ? second : first);
  };
  return week.jobs.flatMap((job) => {
    if (job.at < from || job.at >= to) return [];
    const column = settle(columnOf(job.at));
    const row = heights[column] ?? 0;
    heights[column] = row + 1;
    return [{ job, column, row }];
  });
}

/** From the largest square to the smallest: the first whose tallest column fits. A quiet week is drawn large, a busy one small. */
const PITCHES = [36, 28, 22, 18, 15, 12, 10, 8, 6] as const;

/** How steep a burst is once it has settled. */
const SETTLED = 2;
/** How many sizes larger settling has to make the squares to be worth moving any of them. */
const WORTH = 2;

/** The week at the size that fits. A busy hour is let settle beside itself when it would shrink all the rest. */
export function fit(week: Pick<Week, "days" | "jobs">, width: number, height: number): { pitch: number; columns: number; squares: Square[] } {
  const at = (index: number, steep?: number) => {
    const pitch = PITCHES[index] ?? PITCHES[PITCHES.length - 1] ?? 6;
    const columns = Math.max(7, Math.floor(width / pitch));
    return { pitch, columns, squares: stack(week, columns, steep) };
  };
  const first = (steep?: number) => {
    const index = PITCHES.findIndex((pitch, size) => at(size, steep).squares.every(({ row }) => (row + 1) * pitch <= height));
    return index < 0 ? PITCHES.length - 1 : index;
  };
  const plain = first();
  if (plain < WORTH) return at(plain);
  const settled = first(SETTLED);
  return plain - settled >= WORTH ? at(settled, SETTLED) : at(plain);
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

/** What is lit, in a line under the squares: "32 jobs failed this week". */
export function litWords(week: Week, lit: Exclude<Lit, null>): string {
  const from = week.days[0] ?? 0;
  const about = week.jobs.filter((job) => job.at >= from && isLit(job, lit, week.top));
  const jobs = `${about.length} ${about.length === 1 ? "job" : "jobs"}`;
  switch (lit) {
    case "failed":
      return about.length === 0 ? "No jobs failed this week" : `${jobs} failed this week`;
    case "top":
      return week.top === null ? "Nobody has spent anything this week" : `${jobs} from ${week.top}, who spent the most`;
    case "now": {
      const running = about.filter(({ state }) => state === "running").length;
      const parts = [...(running > 0 ? [`${running} running`] : []), ...(about.length > running ? [`${about.length - running} waiting`] : [])];
      return parts.length === 0 ? "Nothing is running or waiting" : `${parts.join(", ")} right now`;
    }
    case "video":
    case "image": {
      const kind = lit === "video" ? "video" : "picture";
      return about.length === 0 ? `No ${kind} jobs this week` : `${about.length} ${kind} ${about.length === 1 ? "job" : "jobs"} this week`;
    }
  }
}
