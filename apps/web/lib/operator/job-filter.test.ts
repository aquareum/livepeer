import { describe, expect, it } from "vitest";

import { jobsPage, matchesJob, narrowJobs, readJobsSearch } from "./job-filter";
import { jobsHref } from "./list-href";

const job = { id: "0193-aa", app: "livepeer/text-to-video", actor_id: "cus_5eh" };

describe("searching jobs", () => {
  it("finds one by who asked, what ran, or an id", () => {
    for (const search of ["fernhill", "Text to video", "text-to-video", "cus_5eh", "0193-AA", "  "]) expect(matchesJob(job, search, "Fernhill Media")).toBe(true);
    expect(matchesJob(job, "osprey", "Fernhill Media")).toBe(false);
    expect(matchesJob(job, "fernhill")).toBe(false);
  });
});

describe("narrowing jobs", () => {
  const made = (id: string, state: "queued" | "failed" | "uncertain" | "succeeded", actor_id: string, app: string, created_at: string) => ({ id, state, actor_id, app, created_at });
  const jobs = [
    made("j5", "queued", "ada", "text-to-image", "2026-12-27T12:00:00Z"),
    made("j4", "failed", "ada", "text-to-video", "2026-12-26T12:00:00Z"),
    made("j3", "uncertain", "sam", "text-to-video", "2026-12-26T09:00:00Z"),
    made("j2", "succeeded", "sam", "text-to-image", "2026-12-25T12:00:00Z"),
    made("j1", "succeeded", "ada", "music", "2026-12-24T12:00:00Z"),
  ];
  const ids = (search: Parameters<typeof readJobsSearch>[0], moments = {}) => narrowJobs(jobs, readJobsSearch(search), moments, { ada: "Ada", sam: "Sam" }).map(({ id }) => id);

  it("leaves what every choice allows, with any number of each", () => {
    expect(ids({})).toEqual(["j5", "j4", "j3", "j2", "j1"]);
    expect(ids({ status: ["queued", "succeeded"] })).toEqual(["j5", "j2", "j1"]);
    expect(ids({ status: "succeeded", person: "ada" })).toEqual(["j1"]);
    expect(ids({ model: ["music", "text-to-video"], q: "ada" })).toEqual(["j4", "j1"]);
    expect(ids({}, { from: "2026-12-25T12:00:00Z", until: "2026-12-26T12:00:00Z" })).toEqual(["j3", "j2"]);
  });

  it("counts one with no known end among the failed, and can be asked for those alone", () => {
    expect(ids({ status: "failed" })).toEqual(["j4", "j3"]);
    expect(ids({ status: "uncertain" })).toEqual(["j3"]);
  });

  it("keeps what is chosen in the address, and passes over what isn't a choice", () => {
    const { before, ...filter } = readJobsSearch({ status: ["failed", "nope"], person: "ada", model: "music", from: "2026-12-01", to: "soon", q: " kling ", before: "j3" });
    expect(before).toBe("j3");
    expect(jobsHref(filter, before)).toBe("/console/jobs?q=kling&status=failed&person=ada&model=music&from=2026-12-01&before=j3");
    expect(jobsHref(readJobsSearch({}))).toBe("/console/jobs");
  });

  it("pages back through them, and starts again from a job that has gone", () => {
    expect(jobsPage(jobs, null, 2)).toEqual({ page: jobs.slice(0, 2), older: "j4" });
    expect(jobsPage(jobs, "j4", 2)).toEqual({ page: jobs.slice(2, 4), older: "j2" });
    expect(jobsPage(jobs, "j2", 2)).toEqual({ page: jobs.slice(4), older: null });
    expect(jobsPage(jobs, "gone", 2).page).toEqual(jobs.slice(0, 2));
  });
});
