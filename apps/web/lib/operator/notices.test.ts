import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({ requireOperator: vi.fn(), getEngineHealth: vi.fn(), listJobs: vi.fn(), standing: vi.fn(), waiting: vi.fn(), findings: vi.fn() }));
vi.mock("./client", () => ({ requireOperator: mocks.requireOperator, buildReaderClient: async () => ({ getEngineHealth: mocks.getEngineHealth, listJobs: mocks.listJobs }) }));
vi.mock("./funding", () => ({ keptStanding: mocks.standing }));
vi.mock("../instance", () => ({ instance: async () => ({}) }));
vi.mock("../moderation", () => ({ reportDesk: () => ({}) }));
vi.mock("../moderation/filing", async (original) => ({ ...(await original<typeof import("../moderation/filing")>()), waitingReports: mocks.waiting }));
vi.mock("../team-agents/findings", () => ({ agentFindings: () => ({ list: mocks.findings }) }));

import { GET } from "../../app/console/alerts/open/route";
import { emptyDatabase, useTestDatabase } from "../data/testing";
import { doneAlerts, forgetService, openAlerts } from "./notices";

useTestDatabase();

const finding = { id: "fnd_1", agent: "Night watch", title: "Eight jobs failed", detail: "All on one machine.", created_at: "2026-12-26T11:00:00Z", closed_at: null, closed_by: null };

describe("the console's alerts", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    forgetService();
    await emptyDatabase();
    mocks.requireOperator.mockResolvedValue({ role: "viewer" });
    mocks.getEngineHealth.mockImplementation(async () => ({ data: { ready: true, discovery_fresh: true, cost_sync_at: new Date().toISOString(), cost_sync_error: null, oldest_queued_s: null } }));
    mocks.listJobs.mockResolvedValue({ data: [] });
    mocks.standing.mockResolvedValue({ funded_usd: 100, left_usd: 60, state: "active" });
    mocks.waiting.mockResolvedValue({ all: 0 });
    mocks.findings.mockResolvedValue([]);
  });

  it("are none when nothing is wrong", async () => {
    expect(await openAlerts()).toEqual([]);
  });

  it("lead each thing that is wrong to where it is dealt with, with what agents found after", async () => {
    mocks.standing.mockResolvedValue({ funded_usd: 100, left_usd: 0, state: "blocked" });
    mocks.findings.mockImplementation(async (which: string) => (which === "open" ? [finding] : []));
    expect(await openAlerts()).toMatchObject([{ from: "service", kind: "funds_low", href: "/console/funding", ended_at: null }, { from: "agent", id: "fnd_1", title: "Eight jobs failed" }]);
  });

  it("are done once they are over, whatever ended last first", async () => {
    mocks.waiting.mockResolvedValue({ all: 2 });
    await openAlerts();
    mocks.waiting.mockResolvedValue({ all: 0 });
    mocks.findings.mockImplementation(async (which: string) => (which === "closed" ? [{ ...finding, closed_at: "2026-12-26T11:30:00Z" }] : []));
    expect(await openAlerts()).toEqual([]);
    expect((await doneAlerts()).map(({ from }) => from).sort()).toEqual(["agent", "service"]);
  });

  it("ask the engine once for everyone looking, and again straight away after it didn't answer", async () => {
    const now = Date.now();
    await openAlerts(now);
    await openAlerts(now + 29_000);
    expect(mocks.getEngineHealth).toHaveBeenCalledTimes(1);
    mocks.getEngineHealth.mockRejectedValueOnce(new Error("down"));
    expect(await openAlerts(now + 30_000)).toMatchObject([{ kind: "engine_unreachable", href: "/console/system" }]);
    expect(await openAlerts(now + 30_001)).toEqual([]);
    expect(mocks.getEngineHealth).toHaveBeenCalledTimes(3);
  });

  it("are told to the people who run the instance and nobody else", async () => {
    expect((await GET()).status).toBe(200);
    mocks.requireOperator.mockRejectedValueOnce(new Error("Operator role required"));
    const refused = await GET();
    expect([refused.status, await refused.text()]).toEqual([404, ""]);
  });
});
