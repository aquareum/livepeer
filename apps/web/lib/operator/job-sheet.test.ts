import { createMockProvider, createOperatorClient, type EngineJob, type EngineJobCost, type OwnJob } from "@livepeer/api-client";
import type { JobsFilter } from "@livepeer/console";
import { describe, expect, it } from "vitest";

import { readJobsSearch } from "./job-filter";
import { searchOf, sheetName, sheetResponse, timeCell, zoneOf } from "../spreadsheet";
import { costSheet } from "./cost-sheet";
import { jobSheet, ownJobSheet } from "./job-sheet";

const ALL: JobsFilter = { statuses: [], people: [], models: [], when: "any", search: "" };
const zone = "America/New_York";
const at = (minutes: number) => new Date(Date.parse("2026-12-30T12:00:00Z") + minutes * 60_000).toISOString();
const job = (id: string, over: Partial<EngineJob> = {}) => ({ id, app: "livepeer/text-to-video", actor_id: "ada", mode: "async", state: "succeeded", attempts: [{}], failure: null, created_at: at(0), started_at: at(1), completed_at: at(2), ...over }) as unknown as EngineJob;
const observed = { status: "observed", fees: { fee_eth: "0.000100000", fee_usd: "0.360000", row_count: 1 } } as unknown as EngineJobCost;

/** An engine that lists these, newest first, and knows these costs. */
const engine = (jobs: EngineJob[], costs: Record<string, EngineJobCost | null> = {}) => {
  const asked: string[][] = [];
  return {
    asked,
    client: {
      listJobs: async (limit = 50, before?: string) => ({ source: "live" as const, data: jobs.filter((one) => !before || Date.parse(one.created_at) < Date.parse(before)).slice(0, limit) }),
      listJobCustomers: async (ids: ReadonlyArray<string>) => ({ source: "live" as const, data: Object.fromEntries(ids.map((id) => [id, `team-${id}`])) }),
      listJobCosts: async (ids: ReadonlyArray<string>) => {
        asked.push([...ids]);
        return { source: "live" as const, data: Object.fromEntries(ids.map((id) => [id, id in costs ? (costs[id] ?? null) : observed])) };
      },
    },
  };
};
const read = async (parts: AsyncGenerator<string>) => {
  let file = "";
  for await (const part of parts) file += part;
  const [head = "", ...lines] = file.replace("\uFEFF", "").trimEnd().split("\r\n");
  return lines.map((line) => Object.fromEntries(head.split(",").map((name, index) => [name, line.split(",")[index]])));
};
const how = { zone, selling: false, names: { ada: "Ada" } };

describe("jobs as a spreadsheet", () => {
  it("has a job's facts, by the clock where the reader is", async () => {
    expect(await read(jobSheet(engine([job("j1")]).client, ALL, {}, how))).toEqual([
      { "Asked for (America/New_York)": "2026-12-30 07:00", "Ended (America/New_York)": "2026-12-30 07:02", Model: "Text to video", Who: "Ada", Customer: "", Status: "Succeeded", "Ran (seconds)": "60", "Cost (USD)": "0.36", "Cost (ETH)": "0.000100000", "Cost is": "Final", "Model ID": "livepeer/text-to-video", "Account ID": "ada", "Job ID": "j1" },
    ]);
  });

  it("goes further back than the engine lists at once, and reads costs a lot at a time", async () => {
    const jobs = Array.from({ length: 1203 }, (_, index) => job(`j${index}`, { created_at: at(-index) }));
    const { client, asked } = engine(jobs);
    const rows = await read(jobSheet(client, ALL, {}, how));
    expect(rows.map((row) => row["Job ID"])).toEqual(jobs.map(({ id }) => id));
    expect(Math.max(...asked.map((ids) => ids.length))).toBe(100);
  });

  it("says which of an app's customers a shared key's job was for, and is narrowed by it", async () => {
    const jobs = [job("own"), job("1", { actor_id: "shared-key-site" }), job("2", { actor_id: "shared-key-site" })];
    expect((await read(jobSheet(engine(jobs).client, ALL, {}, how))).map((row) => row.Customer)).toEqual(["", "team-1", "team-2"]);
    expect((await read(jobSheet(engine(jobs).client, { ...ALL, search: "team-2" }, {}, how))).map((row) => row["Job ID"])).toEqual(["2"]);
  });

  it("has only what the page is narrowed to", async () => {
    const jobs = [job("new", { created_at: at(5) }), job("failed", { state: "failed" }), job("other", { state: "failed", actor_id: "sam" }), job("old", { state: "failed", created_at: at(-90) })];
    const rows = await read(jobSheet(engine(jobs).client, { ...ALL, statuses: ["failed"], people: ["ada"] }, { from: at(-60) }, how));
    expect(rows.map((row) => row["Job ID"])).toEqual(["failed"]);
  });

  it("says why a cost is missing, and never makes one nothing", async () => {
    const jobs = [job("unread"), job("pending"), job("eth"), job("running", { state: "running", completed_at: null }), job("cancelled", { state: "failed", attempts: [], started_at: null, failure: { reason: "cancelled" } as EngineJob["failure"] })];
    const { client, asked } = engine(jobs, { unread: null, pending: { ...observed, status: "pending" }, eth: { ...observed, fees: { ...observed.fees, fee_usd: null } } });
    const rows = await read(jobSheet(client, ALL, {}, how));
    expect(rows.map((row) => [row["Job ID"], row.Status, row["Cost (USD)"], row["Cost is"]])).toEqual([["unread", "Succeeded", "", "Not known"], ["pending", "Succeeded", "", "Not final yet"], ["eth", "Succeeded", "", "Final"], ["running", "Running", "", "Not final yet"], ["cancelled", "Cancelled", "0", "Final"]]);
    expect(asked).toEqual([["unread", "pending", "eth"]]);
  });

  it("agrees with the sample engine about how many there are", async () => {
    const client = createOperatorClient({ provider: createMockProvider(), env: { MOCK_ONLY: "1" }, pricing: { creditsPerUsd: 100, default: 1.3 } });
    const listed = (await client.listJobs(500)).data.map(({ id }) => id);
    expect((await read(jobSheet(client, ALL, {}, how))).slice(0, 50).map((row) => row["Job ID"])).toEqual(listed.slice(0, 50));
  });

  it("gives a person their own, with nobody named", async () => {
    const own: OwnJob = { id: "j1", app: "text-to-image", state: "succeeded", cost_usd: null, created_at: at(0), started_at: at(0), completed_at: at(1) };
    const [row] = await read(ownJobSheet(async () => [own], "UTC", 100));
    expect(row).toMatchObject({ "Asked for (UTC)": "2026-12-30 12:00", "Cost (USD)": "", "Cost is": "Not final yet" });
    expect(Object.keys(row ?? {})).not.toContain("Who");
  });
});

describe("costs as a spreadsheet", () => {
  const row = { id: "cus_1", name: "=Fernhill", jobs: 3, spent: 1.2, failed: 0.2, pending: 0, revenue: 1.5, margin: 0.3 };
  const days = { from: "2026-12-01", to: "2026-12-30" };

  it("has the page's figures, and an account that couldn't be read with none", async () => {
    const rows = await read(costSheet({ rows: [row], unread: [{ id: "cus_2", name: "Osprey" }], by: "customer", selling: true, ...days }));
    expect(rows[0]).toEqual({ Customer: "'=Fernhill", Jobs: "3", "Estimated revenue (USD)": "1.5", "Network cost (USD)": "1.2", "On failed jobs (USD)": "0.2", "Estimated margin (USD)": "0.3", From: "2026-12-01", To: "2026-12-30", "Account ID": "cus_1", Note: "" });
    expect(rows[1]).toMatchObject({ Customer: "Osprey", Jobs: "", "Network cost (USD)": "", Note: "Costs couldn't be read" });
  });

  it("says nothing of revenue where nothing is sold", async () => {
    const [line] = await read(costSheet({ rows: [row], unread: [], by: "team", selling: false, ...days }));
    expect(Object.keys(line ?? {})).toEqual(["Person or shared key", "Jobs", "Spent (USD)", "On failed jobs (USD)", "From", "To", "Account ID"]);
  });

  it("says which app a customer came through, and gives no account of its own", async () => {
    const theirs = { ...row, id: "x", name: "team-1", through: { customer: "team-1", app: "Website", account: "key_1" }, revenue: null, margin: null };
    const rows = await read(costSheet({ rows: [theirs, row], unread: [], by: "customer", selling: true, ...days }));
    expect(rows[0]).toMatchObject({ Customer: "team-1", "Shared key": "Website", "Estimated revenue (USD)": "", "Account ID": "" });
    expect(rows[1]).toMatchObject({ "Shared key": "", "Account ID": "cus_1" });
  });
});

describe("the file", () => {
  it("reads the page's choices from its address, and the reader's time zone", () => {
    const params = new URLSearchParams("when=week&status=failed&person=ada&person=sam&q=video&zone=Asia/Tokyo");
    expect(readJobsSearch(searchOf(params))).toEqual({ statuses: ["failed"], people: ["ada", "sam"], models: [], when: "week", search: "video" });
    expect([zoneOf(params, zone), zoneOf(new URLSearchParams("zone=Mars/Base"), zone)]).toEqual(["Asia/Tokyo", zone]);
  });

  it("is named after the days in it", () => {
    const now = new Date("2026-12-31T03:00:00Z");
    expect(sheetName("jobs", zone, {}, now)).toBe("jobs-2026-12-30.csv");
    expect(sheetName("jobs", zone, { from: "2026-12-01T05:00:00Z" }, now)).toBe("jobs-2026-12-01-to-2026-12-30.csv");
    expect(sheetName("jobs", zone, { from: "2026-11-01T04:00:00Z", until: "2026-12-01T05:00:00Z" }, now)).toBe("jobs-2026-11-01-to-2026-11-30.csv");
    expect(timeCell(null, zone)).toBeNull();
  });

  it("breaks off when it can't be finished, and stops reading when nobody wants it", async () => {
    let stopped = false;
    async function* parts(fails: boolean) {
      try {
        yield "a\r\n";
        if (fails) throw new Error("the engine stopped");
        yield "b\r\n";
      } finally {
        stopped = true;
      }
    }
    await expect(sheetResponse("jobs.csv", parts(true)).text()).rejects.toThrow("the engine stopped");
    stopped = false;
    const reader = sheetResponse("jobs.csv", parts(false)).body!.getReader();
    await reader.read();
    await reader.cancel();
    expect(stopped).toBe(true);
  });
});
