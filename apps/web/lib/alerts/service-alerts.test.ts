import type { EngineHealth, EngineJob, SpendStanding } from "@livepeer/api-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { emptyDatabase, useTestDatabase } from "../data/testing";
import type { ServiceReading } from "../public-api/operations";
import { teamAgents } from "../team-agents";
import { SAME_ALERT_MS, serviceAlerts } from "./service-alerts";

useTestDatabase();

const START = Date.parse("2026-12-26T12:00:00Z");
const at = (ms: number) => vi.setSystemTime(START + ms);
const MINUTE = 60_000;

const reading = (over: Partial<ServiceReading> = {}): ServiceReading => ({
  health: { ready: true, discovery_fresh: true, cost_sync_at: new Date(Date.now()).toISOString(), cost_sync_error: null, oldest_queued_s: null } as EngineHealth,
  jobs: [],
  funds: { funded_usd: 100, left_usd: 60, state: "active" } as SpendStanding,
  waiting: 0,
  ...over,
});
const out = { funded_usd: 100, left_usd: 0, state: "blocked" } as SpendStanding;
const kinds = async (which: "open" | "ended") => (await serviceAlerts().list(which)).map(({ kind }) => kind);

describe("what was wrong with the service", () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at(0);
    await emptyDatabase();
  });
  afterEach(() => vi.useRealTimers());

  it("is kept from when it started to when it was right again", async () => {
    await serviceAlerts().note(reading());
    expect(await serviceAlerts().list()).toEqual([]);
    await serviceAlerts().note(reading({ waiting: 1 }));
    at(5 * MINUTE);
    await serviceAlerts().note(reading({ waiting: 2 }));
    expect(await serviceAlerts().list("open")).toEqual([{ id: expect.stringMatching(/^alt_/), kind: "reports_waiting", message: "2 reports are waiting", started_at: "2026-12-26T12:00:00.000Z", ended_at: null }]);
    at(9 * MINUTE);
    await serviceAlerts().note(reading());
    expect(await kinds("open")).toEqual([]);
    expect(await serviceAlerts().list("ended")).toMatchObject([{ kind: "reports_waiting", ended_at: "2026-12-26T12:09:00.000Z" }]);
  });

  it("says when an agent's key is about to expire, until it has a new one", async () => {
    const priya = { userId: "usr_priya", name: "Priya Raman" };
    const night = await teamAgents().add(priya, "Night watch", 30, 0);
    const said = async (days: number) => {
      at(days * 24 * 60 * MINUTE);
      await serviceAlerts().note(reading());
      return (await serviceAlerts().list("open")).map(({ kind, message }) => [kind, message]);
    };
    expect(await said(22)).toEqual([]);
    expect(await said(25)).toEqual([["agent_key_ending", "Night watch's key expires in 5 days"]]);
    expect(await said(29.5)).toEqual([["agent_key_ending", "Night watch's key expires in less than a day"]]);
    expect(await said(30)).toEqual([["agent_key_ending", "Night watch's key has expired"]]);
    at(1 * MINUTE);
    const day = await teamAgents().add(priya, "Day watch", 30, 0);
    expect(await said(30)).toEqual([["agent_key_ending", "The keys of 2 agents have expired or soon will"]]);
    await teamAgents().setPaused(priya, day.id, true);
    await teamAgents().replaceKey(priya, night.id, 90);
    expect(await said(30)).toEqual([]);
  });

  it("goes on as the same one when it is back soon, and is a new one later", async () => {
    await serviceAlerts().note(reading({ funds: out }));
    at(MINUTE);
    await serviceAlerts().note(reading());
    at(MINUTE + SAME_ALERT_MS - 1);
    await serviceAlerts().note(reading({ funds: out }));
    expect(await serviceAlerts().list()).toMatchObject([{ started_at: "2026-12-26T12:00:00.000Z", ended_at: null }]);
    at(SAME_ALERT_MS * 2);
    await serviceAlerts().note(reading());
    at(SAME_ALERT_MS * 3);
    await serviceAlerts().note(reading({ funds: out }));
    expect(await serviceAlerts().list()).toHaveLength(2);
  });

  it("doesn't end because it couldn't be looked at", async () => {
    const failed = Array.from({ length: 10 }, () => ({ state: "failed", created_at: new Date(START).toISOString(), completed_at: new Date(START).toISOString(), failure: null }) as unknown as EngineJob);
    await serviceAlerts().note(reading({ jobs: failed, funds: out }));
    expect((await kinds("open")).sort()).toEqual(["funds_low", "jobs_failing"]);
    at(2 * MINUTE);
    await serviceAlerts().note(reading({ health: null, jobs: null, funds: null }));
    expect((await kinds("open")).sort()).toEqual(["engine_unreachable", "funds_low", "jobs_failing"]);
    at(4 * MINUTE);
    await serviceAlerts().note(reading());
    expect(await kinds("open")).toEqual([]);
  });

  it("is kept once when two servers notice it together, and for 90 days once it is over", async () => {
    await Promise.all([serviceAlerts().note(reading({ waiting: 1 })), serviceAlerts().note(reading({ waiting: 1 }))]);
    expect(await serviceAlerts().list()).toHaveLength(1);
    await serviceAlerts().note(reading());
    at(91 * 24 * 60 * MINUTE);
    await serviceAlerts().note(reading({ funds: out }));
    expect((await serviceAlerts().list()).map(({ kind }) => kind)).toEqual(["funds_low"]);
  });
});
