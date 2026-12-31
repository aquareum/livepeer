import { describe, expect, it } from "vitest";

import { jobPages } from "./index";

const at = (ms: number) => new Date(Date.parse("2026-12-30T12:00:00Z") + ms).toISOString();
const job = (id: number, ms: number) => ({ id: `job_${id}`, created_at: at(ms) });

/** Lists as the engine does: newest first, only those before a time. */
const engine = (jobs: ReadonlyArray<{ id: string; created_at: string }>) => {
  const asked: Array<string | undefined> = [];
  const read = async (limit: number, before?: string) => {
    asked.push(before);
    return jobs.filter((one) => !before || Date.parse(one.created_at) < Date.parse(before)).slice(0, limit);
  };
  return { asked, read };
};
const all = async (pages: AsyncGenerator<Array<{ id: string }>>) => {
  const ids: string[] = [];
  for await (const page of pages) ids.push(...page.map(({ id }) => id));
  return ids;
};

describe("reading back through jobs", () => {
  const jobs = Array.from({ length: 23 }, (_, index) => job(index, -index * 1000));
  const ids = jobs.map(({ id }) => id);

  it("reads every one, once", async () => {
    expect(await all(jobPages(engine(jobs).read, {}, 5))).toEqual(ids);
    expect(await all(jobPages(engine([]).read))).toEqual([]);
  });

  it("starts and stops where it is asked to", async () => {
    const { asked, read } = engine(jobs);
    expect(await all(jobPages(read, { from: at(-9000), until: at(-3000) }, 5))).toEqual(ids.slice(4, 10));
    expect(asked[0]).toBe(at(-3000));
    expect(asked).toHaveLength(2);
  });

  it("loses none that share a moment with the end of a page", async () => {
    const shared = [job(1, 0), job(2, -5), job(3, -5), job(4, -5), job(5, -9)];
    expect(await all(jobPages(engine(shared).read, {}, 3))).toEqual(["job_1", "job_2", "job_3", "job_4", "job_5"]);
  });

  it("ends even when one moment fills a page", async () => {
    const shared = [job(1, -5), job(2, -5), job(3, -5), job(4, -9)];
    expect(await all(jobPages(engine(shared).read, {}, 2))).toEqual(["job_1", "job_2", "job_4"]);
  });

  it("reads no further than whoever is reading does", async () => {
    const { asked, read } = engine(jobs);
    for await (const page of jobPages(read, {}, 5)) if (page.length) break;
    expect(asked).toHaveLength(1);
  });
});
