import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { emptyDatabase, useTestDatabase } from "../data/testing";
import { CLAIM_MS, MAX_CLAIMS, jobClaims } from "./claims";
import { teamAgents } from "./index";

useTestDatabase();

const START = Date.parse("2026-12-26T12:00:00Z");
const at = (ms: number) => vi.setSystemTime(START + ms);
const priya = { userId: "usr_priya", name: "Priya Raman" };

describe("a job an agent on the team is looking into", () => {
  let night: string;
  let day: string;
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at(0);
    await emptyDatabase();
    night = (await teamAgents().add(priya, "Night watch", 30, 0)).id;
    day = (await teamAgents().add(priya, "Day watch", 90, 0)).id;
  });
  afterEach(() => vi.useRealTimers());

  it("is one agent's until it lapses or is let go", async () => {
    expect(await jobClaims().claim(night, "job_1")).toEqual({ job_id: "job_1", agent: "Night watch", claimed_at: "2026-12-26T12:00:00.000Z", until: "2026-12-26T12:30:00.000Z" });
    await expect(jobClaims().claim(day, "job_1")).rejects.toMatchObject({ code: "job_held", message: expect.stringContaining("Night watch") });
    expect(await jobClaims().release(day, "job_1")).toBe(false);
    expect(await jobClaims().release(night, "job_1")).toBe(true);
    expect(await jobClaims().claim(day, "job_1")).toMatchObject({ agent: "Day watch" });
    at(CLAIM_MS);
    expect(await jobClaims().list()).toEqual([]);
    expect(await jobClaims().claim(night, "job_1")).toMatchObject({ agent: "Night watch" });
  });

  it("is kept for longer by the agent that has it, from when it took it", async () => {
    await jobClaims().claim(night, "job_1");
    at(CLAIM_MS - 1);
    await jobClaims().claim(night, "job_1");
    at(CLAIM_MS + 1);
    expect(await jobClaims().list()).toMatchObject([{ job_id: "job_1", claimed_at: "2026-12-26T12:00:00.000Z" }]);
  });

  it("goes to one of two that ask at once", async () => {
    const asked = await Promise.allSettled([jobClaims().claim(night, "job_1"), jobClaims().claim(day, "job_1")]);
    expect(asked.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("is free again once its agent is paused, is removed or has no key that works", async () => {
    await jobClaims().claim(night, "job_1");
    await teamAgents().setPaused(priya, night, true);
    expect(await jobClaims().list()).toEqual([]);
    expect(await jobClaims().claim(day, "job_1")).toMatchObject({ agent: "Day watch" });
    await teamAgents().remove(priya, day);
    expect(await jobClaims().list()).toEqual([]);
    expect(await jobClaims().claim(day, "job_1")).toBeNull();

    await teamAgents().setPaused(priya, night, false);
    at(30 * 24 * 60 * 60_000 - 1000);
    await jobClaims().claim(night, "job_2");
    expect(await jobClaims().list()).toHaveLength(1);
    at(30 * 24 * 60 * 60_000);
    expect(await jobClaims().list()).toEqual([]);
  });

  it("is one of only so many an agent has at a time", async () => {
    for (let count = 0; count < MAX_CLAIMS; count += 1) await jobClaims().claim(night, `job_${count}`);
    await expect(jobClaims().claim(night, "job_more")).rejects.toMatchObject({ code: "claim_limit" });
    expect(await jobClaims().claim(night, "job_0")).toMatchObject({ job_id: "job_0" });
    expect(await jobClaims().claim(day, "job_more")).toMatchObject({ agent: "Day watch" });
  });
});
