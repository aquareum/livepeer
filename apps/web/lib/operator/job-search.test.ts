import { describe, expect, it } from "vitest";

import { matchesJob } from "./job-search";

const job = { id: "0193-aa", app: "livepeer/text-to-video", actor_id: "cus_5eh" };

describe("searching jobs", () => {
  it("finds one by who asked, what ran, or an id", () => {
    for (const search of ["fernhill", "Text to video", "text-to-video", "cus_5eh", "0193-AA", "  "]) expect(matchesJob(job, search, "Fernhill Media")).toBe(true);
    expect(matchesJob(job, "osprey", "Fernhill Media")).toBe(false);
    expect(matchesJob(job, "fernhill")).toBe(false);
  });
});
