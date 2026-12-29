import { fit, isLit, litWords, stack, todayWords, type Week, type WeekJob } from "@livepeer/console";
import { describe, expect, it } from "vitest";

const DAY = 86_400_000;
const days = Array.from({ length: 8 }, (_, index) => index * DAY);
const job = (id: string, at: number, more: Partial<WeekJob> = {}): WeekJob => ({ id, at, makes: "video", state: "succeeded", model: "Text to video", who: "Jo", ...more });
const week = (jobs: WeekJob[]): Week => ({ days, jobs, top: "Jo" });

describe("the week as a skyline", () => {
  it("puts each job on the ones before it, where its time falls, and leaves out what is outside the week", () => {
    const squares = stack(week([job("a", 0), job("b", 10), job("c", 6.5 * DAY), job("late", 8 * DAY)]), 7);
    expect(squares.map(({ job: { id }, column, row }) => [id, column, row])).toEqual([["a", 0, 0], ["b", 0, 1], ["c", 6, 0]]);
  });

  it("draws a quiet week large and a busy one small enough to fit", () => {
    const busy = Array.from({ length: 400 }, (_, index) => job(`j${index}`, (index / 400) * 7 * DAY));
    const quiet = fit(week([job("a", 0)]), 1000, 200);
    const full = fit(week(busy), 1000, 200);
    expect(quiet.pitch).toBeGreaterThan(full.pitch);
    expect(Math.max(...full.squares.map(({ row }) => row + 1)) * full.pitch).toBeLessThanOrEqual(200);
  });

  it("lights what a question is about", () => {
    expect(isLit(job("a", 0, { state: "failed" }), "failed", "Jo")).toBe(true);
    expect(isLit(job("a", 0, { state: "waiting" }), "now", "Jo")).toBe(true);
    expect(isLit(job("a", 0, { who: "Sam" }), "top", "Jo")).toBe(false);
    expect(isLit(job("a", 0), "image", "Jo")).toBe(false);
  });

  it("says what is lit", () => {
    const jobs = [job("a", 0, { state: "failed" }), job("b", 1, { makes: "image", who: "Sam" }), job("c", 2, { state: "running" }), job("d", 3, { state: "waiting" })];
    expect(litWords(week(jobs), "failed")).toBe("1 job failed this week");
    expect(litWords(week(jobs), "top")).toBe("3 jobs from Jo, who spent the most");
    expect(litWords(week(jobs), "now")).toBe("1 running, 1 waiting right now");
    expect(litWords(week(jobs), "image")).toBe("1 picture job this week");
    expect(litWords(week([]), "now")).toBe("Nothing is running or waiting");
  });

  it("says today in a line", () => {
    expect(todayWords(week([job("old", 0)]))).toBe("Nothing has run yet today.");
    expect(todayWords(week([job("a", 6.1 * DAY), job("b", 6.2 * DAY, { state: "failed" }), job("c", 6.3 * DAY, { state: "running" })]))).toBe("3 jobs today, 1 failed, 1 running now.");
  });
});
