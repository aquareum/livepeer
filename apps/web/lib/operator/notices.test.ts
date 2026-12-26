import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({ requireOperator: vi.fn(), getEngineHealth: vi.fn(), listJobs: vi.fn(), standing: vi.fn(), waiting: vi.fn(), list: vi.fn() }));
vi.mock("./client", () => ({ requireOperator: mocks.requireOperator, buildReaderClient: async () => ({ getEngineHealth: mocks.getEngineHealth, listJobs: mocks.listJobs }) }));
vi.mock("./funding", () => ({ keptStanding: mocks.standing }));
vi.mock("../instance", () => ({ instance: async () => ({}) }));
vi.mock("../moderation", () => ({ reportDesk: () => ({}) }));
vi.mock("../moderation/filing", async (original) => ({ ...(await original<typeof import("../moderation/filing")>()), waitingReports: mocks.waiting }));
vi.mock("../team-agents/findings", () => ({ agentFindings: () => ({ list: mocks.list }) }));

import { GET } from "../../app/console/alerts/open/route";
import { consoleNotices, forgetService } from "./notices";

const NOW = Date.parse("2026-12-26T12:00:00Z");
const health = { ready: true, discovery_fresh: true, cost_sync_at: "2026-12-26T11:59:00Z", cost_sync_error: null, oldest_queued_s: null };
const finding = { id: "fnd_1", agent: "Night watch", title: "Eight jobs failed", detail: "All on one machine.", created_at: "2026-12-26T11:00:00Z", closed_at: null, closed_by: null };

describe("what the console's bell holds", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    forgetService();
    mocks.requireOperator.mockResolvedValue({ role: "viewer" });
    mocks.getEngineHealth.mockResolvedValue({ data: health });
    mocks.listJobs.mockResolvedValue({ data: [] });
    mocks.standing.mockResolvedValue({ funded_usd: 100, left_usd: 60, state: "active" });
    mocks.waiting.mockResolvedValue({ all: 0 });
    mocks.list.mockResolvedValue([]);
  });

  it("holds nothing when nothing is wrong", async () => {
    expect(await consoleNotices(NOW)).toEqual({ attention: [], open: [], done: [] });
  });

  it("leads each thing that is wrong to where it is dealt with, and keeps open and done apart", async () => {
    mocks.getEngineHealth.mockResolvedValue({ data: { ...health, discovery_fresh: false } });
    mocks.standing.mockResolvedValue({ funded_usd: 100, left_usd: 0, state: "blocked" });
    mocks.waiting.mockResolvedValue({ all: 2 });
    mocks.list.mockImplementation(async (which: string) => (which === "open" ? [finding] : [{ ...finding, id: "fnd_0" }]));
    const notices = await consoleNotices(NOW);
    expect(notices.attention.map(({ kind, href }) => [kind, href])).toEqual([["discovery_stale", "/console/system"], ["funds_low", "/console/funding"], ["reports_waiting", "/console/reports"]]);
    expect([notices.open.map(({ id }) => id), notices.done.map(({ id }) => id)]).toEqual([["fnd_1"], ["fnd_0"]]);
  });

  it("says the engine can't be reached, and still holds the rest", async () => {
    mocks.getEngineHealth.mockRejectedValue(new Error("down"));
    mocks.standing.mockRejectedValue(new Error("down"));
    mocks.list.mockImplementation(async (which: string) => (which === "open" ? [finding] : []));
    const notices = await consoleNotices(NOW);
    expect(notices.attention.map(({ kind }) => kind)).toEqual(["engine_unreachable"]);
    expect(notices.open).toHaveLength(1);
  });

  it("asks the engine once for everyone looking, and reads the findings each time", async () => {
    await consoleNotices(NOW);
    await consoleNotices(NOW + 29_000);
    expect(mocks.getEngineHealth).toHaveBeenCalledTimes(1);
    expect(mocks.list).toHaveBeenCalledTimes(4);
    await consoleNotices(NOW + 30_000);
    expect(mocks.getEngineHealth).toHaveBeenCalledTimes(2);
  });

  it("is told to the people who run the instance and nobody else", async () => {
    expect((await GET()).status).toBe(200);
    mocks.requireOperator.mockRejectedValueOnce(new Error("Operator role required"));
    const refused = await GET();
    expect([refused.status, await refused.text()]).toEqual([404, ""]);
  });
});
