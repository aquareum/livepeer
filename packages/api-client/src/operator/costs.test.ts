import { describe, expect, it } from "vitest";

import { createMockProvider, createOperatorClient } from "../index";
import { costFigures, costsByAccount, costsByApp } from "./costs";

const fees = (usd: string, rows = 1) => ({ fee_eth: "0", fee_usd: usd, row_count: rows });
const markup = { default: 1.5, perApp: { "livepeer/chat": 2 } };

describe("what Costs adds up", () => {
  const apps = {
    "livepeer/chat": { delivered: fees("1", 4), failed_after_payment: fees("0.5"), uncertain: fees("0.25") },
    "livepeer/music": { delivered: fees("2", 2), pending: fees("3") },
  };

  it("counts failed work as spent and not as earned, and leaves out what hasn't ended", () => {
    expect(costFigures(apps, markup)).toEqual({ jobs: 8, spent: 3.75, failed: 0.75, pending: 3, revenue: 5, margin: 1.25 });
  });

  it("has no revenue or margin where nothing is sold", () => {
    expect(costFigures(apps, null)).toMatchObject({ spent: 3.75, revenue: null, margin: null });
  });

  it("comes to the same total by model or service as by account", async () => {
    const client = createOperatorClient({ env: { MOCK_ONLY: "1" }, provider: createMockProvider(), pricing: { creditsPerUsd: 100, default: 1 } });
    const accounts = [...new Set((await client.listJobs(500)).data.map((job) => job.actor_id))].map((id) => ({ id, name: id }));
    const summary = (await client.getCostSummary(30)).data;
    const byAccount = costsByAccount(accounts, (await client.getAccountCosts(accounts.map(({ id }) => id), 30)).data, markup);
    const sum = (rows: ReadonlyArray<{ spent: number; revenue: number | null }>, key: "spent" | "revenue") => rows.reduce((total, row) => total + (row[key] ?? 0), 0);
    const whole = costFigures(summary.by_app, markup);
    for (const rows of [costsByApp(summary, markup), byAccount]) {
      expect(sum(rows, "spent")).toBeCloseTo(whole.spent, 6);
      expect(sum(rows, "revenue")).toBeCloseTo(whole.revenue ?? 0, 6);
    }
  });

  it("leaves out an account that ran nothing, and puts the most spent first", () => {
    const summary = (usd: string, jobs: number) => ({ start: "", end: "", by_class: {} as never, jobs_with_cost: jobs, jobs_pending: 0, by_app: jobs ? { "livepeer/chat": { delivered: fees(usd, jobs) } } : {} });
    const rows = costsByAccount([{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }, { id: "d", name: "D" }], { a: summary("1", 1), b: summary("0", 0), c: summary("2", 1), d: null }, null);
    expect(rows.map(({ id }) => id)).toEqual(["c", "a"]);
  });
});
