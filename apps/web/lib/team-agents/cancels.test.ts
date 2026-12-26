import type { AgentPermission, EngineJob, JobCancellation } from "@livepeer/api-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { emptyDatabase, testDatabase, useTestDatabase } from "../data/testing";
import { operatorAudit } from "../operator-devices";
import { ApiError, OPERATIONS, type Context, type Operation } from "../public-api/operations";
import { jobCancelsOver } from "./cancels";
import { jobClaims } from "./claims";
import { teamAgents } from "./index";
import { runForTeamAgent } from "./reads";

useTestDatabase();

const DAY_MS = 24 * 60 * 60_000;
const priya = { userId: "usr_priya", name: "Priya Raman" };
const FIVE: AgentPermission[] = [{ kind: "jobs", mode: "own", per_day: 5 }];
/** An agent an owner lets cancel 5 stuck jobs a day. */
const cancelling = async (name: string): Promise<string> => {
  const { id } = await teamAgents().add(priya, name, 90);
  await teamAgents().setPermissions(priya, id, FIVE);
  return id;
};
const waiting = (id: string, minutes = 20): EngineJob => ({ id, state: "queued", actor_id: "usr_1", attempts: [], failure: null, created_at: new Date(Date.now() - minutes * 60_000).toISOString() }) as unknown as EngineJob;

describe("an agent on the team cancelling a stuck job", () => {
  let night: string;
  const send = vi.fn<(id: string) => Promise<JobCancellation>>();
  const cancels = () => jobCancelsOver(testDatabase(), () => Date.now(), send);
  const cancel = async (job: EngineJob, agent = night) => {
    await jobClaims().claim(agent, job.id);
    try {
      return await cancels().cancel(agent, job);
    } finally {
      await jobClaims().release(agent, job.id);
    }
  };

  beforeEach(async () => {
    await emptyDatabase();
    send.mockReset().mockImplementation(async (id) => ({ cancelled: true, job: { ...waiting(id), state: "failed" } }));
    night = await cancelling("Night watch");
  });

  afterEach(() => vi.useRealTimers());

  it("needs to have taken it, and it to have waited", async () => {
    await expect(cancels().cancel(night, waiting("job_1"))).rejects.toMatchObject({ code: "claim_first" });
    await expect(cancel(waiting("job_1", 9))).rejects.toMatchObject({ code: "job_not_stuck" });
    await expect(cancel({ ...waiting("job_1"), state: "running" })).rejects.toMatchObject({ code: "job_not_waiting" });
    expect(send).not.toHaveBeenCalled();
    expect(await cancel(waiting("job_1"))).toMatchObject({ cancelled: true });
    expect(send).toHaveBeenCalledExactlyOnceWith("job_1");
  });

  it("stops at its limit for 24 hours, which is its own", async () => {
    for (let count = 0; count < 5; count += 1) await cancel(waiting(`job_${count}`));
    await expect(cancel(waiting("job_more"))).rejects.toMatchObject({ code: "cancel_limit" });
    expect(send).toHaveBeenCalledTimes(5);
    const day = await cancelling("Day watch");
    expect(await cancel(waiting("job_more"), day)).toMatchObject({ cancelled: true });
    vi.useFakeTimers({ now: Date.now() + DAY_MS, toFake: ["Date"] });
    expect(await cancel(waiting("job_late"))).toMatchObject({ cancelled: true });
  });

  it("can't pass its limit by asking for several at once", async () => {
    for (let count = 0; count < 4; count += 1) await cancel(waiting(`job_${count}`));
    await jobClaims().claim(night, "job_a");
    await jobClaims().claim(night, "job_b");
    const asked = await Promise.allSettled([cancels().cancel(night, waiting("job_a")), cancels().cancel(night, waiting("job_b"))]);
    expect(asked.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(send).toHaveBeenCalledTimes(5);
  });

  it("isn't counted for one that had stopped waiting, and is for one nobody knows the end of", async () => {
    send.mockResolvedValueOnce({ cancelled: false, job: null });
    expect(await cancel(waiting("job_taken"))).toMatchObject({ cancelled: false });
    send.mockRejectedValueOnce(new Error("no answer"));
    await expect(cancel(waiting("job_lost"))).rejects.toThrow("no answer");
    for (let count = 0; count < 4; count += 1) await cancel(waiting(`job_${count}`));
    await expect(cancel(waiting("job_more"))).rejects.toMatchObject({ code: "cancel_limit" });
  });

  it("is on the record under the agent's own name, and reaching the limit is on the team page", async () => {
    const operation = OPERATIONS.find(({ name }) => name === "operator_cancel_job") as Operation;
    const jobs = Array.from({ length: 6 }, (_, count) => waiting(`job_${count}`));
    const context = { via: "team_agent", teamAgent: { id: night, name: "Night watch", permissions: FIVE }, operator: { listJobs: async () => ({ data: jobs }) }, teamAgents: teamAgents(), jobCancels: cancels(), audit: operatorAudit() } as unknown as Context;
    const ask = async (id: string) => {
      await jobClaims().claim(night, id);
      return runForTeamAgent(operation, context, { id }, (given) => operation.run(context, given)).finally(() => jobClaims().release(night, id));
    };
    expect(await ask("job_0")).toMatchObject({ id: "job_0", state: "failed" });
    expect((await operatorAudit().list(1, { only: "changes" }))[0]).toMatchObject({ user_id: night, user_name: "Night watch", operation: "operator_cancel_job", target: "job_0", detail: "Job cancelled." });
    for (let count = 1; count < 5; count += 1) await ask(`job_${count}`);
    await expect(ask("job_5")).rejects.toMatchObject({ status: 429, code: "cancel_limit" } satisfies Partial<ApiError>);
    expect((await teamAgents().list())[0]?.last_refused?.operation).toBe("operator_cancel_job");
    // Five cancels, the agent's adding and its limit: the one refused was never a change.
    expect(await operatorAudit().list(10, { only: "changes" })).toHaveLength(7);
  });
});
