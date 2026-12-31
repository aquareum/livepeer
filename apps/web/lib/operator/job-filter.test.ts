import { describe, expect, it } from "vitest";

import { matchesJob, narrowJobs, readJobsSearch } from "./job-filter";
import { shownOf } from "./list-filter";
import { customerJobsHref, jobsHref } from "./list-href";

const job = { id: "0193-aa", app: "livepeer/text-to-video", actor_id: "cus_5eh" };

describe("searching jobs", () => {
  it("finds one by who asked, what ran, or an id", () => {
    for (const search of ["fernhill", "Text to video", "text-to-video", "cus_5eh", "0193-AA", "  "]) expect(matchesJob(job, search, "Fernhill Media")).toBe(true);
    expect(matchesJob(job, "osprey", "Fernhill Media")).toBe(false);
    expect(matchesJob(job, "fernhill")).toBe(false);
  });

  it("finds one by the app's own id for its customer", () => {
    expect(matchesJob(job, "team-1", "Website", "team-1")).toBe(true);
    expect(narrowJobs([{ ...job, state: "succeeded", created_at: "2026-12-27T12:00:00Z" }, { ...job, id: "other", state: "succeeded", created_at: "2026-12-27T12:00:00Z" }], readJobsSearch({ q: "team-1" }), {}, {}, { other: "team-1" }).map(({ id }) => id)).toEqual(["other"]);
  });

  it("opens one customer's jobs from Costs without another's that looks like it, or the same id on another key", () => {
    const made = (id: string, actor_id: string) => ({ ...job, id, actor_id, state: "succeeded" as const, created_at: "2026-12-27T12:00:00Z" });
    const jobs = [made("a", "key_1"), made("b", "key_1"), made("c", "key_2"), made("d", "key_1")];
    const long = "x".repeat(128);
    const opened = (customer: string) => {
      const search = new URL(customerJobsHref("key_1", customer), "http://localhost").searchParams;
      return narrowJobs(jobs, readJobsSearch({ q: search.get("q")!, person: search.get("person")! }), {}, {}, { a: "team-1", b: "team-10", c: "team-1", d: long }).map(({ id }) => id);
    };
    expect(opened("team-1")).toEqual(["a"]);
    expect(opened(long)).toEqual(["d"]);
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
    const filter = readJobsSearch({ status: ["failed", "nope"], person: "ada", model: "music", from: "2026-12-01", to: "soon", q: " kling " });
    expect(jobsHref(filter, 100)).toBe("/console/jobs?q=kling&status=failed&person=ada&model=music&from=2026-12-01&show=100");
    expect(jobsHref(readJobsSearch({}))).toBe("/console/jobs");
  });

  it("shows as many as the address asks for, in whole steps, up to the most there are", () => {
    expect([undefined, "100", "120", "9999", "-3", "lots"].map((show) => shownOf(show, 500))).toEqual([50, 100, 150, 500, 50, 50]);
  });
});
