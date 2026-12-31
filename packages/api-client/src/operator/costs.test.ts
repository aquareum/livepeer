import { describe, expect, it } from "vitest";

import { createMockProvider, createOperatorClient } from "../index";
import { costFigures, costsByAccount, costsByApp, costsByCustomer } from "./costs";

const fees = (usd: string, rows = 1) => ({ fee_eth: "0", fee_usd: usd, row_count: rows });
/** Each sum in the sample data is rounded to a millionth of a dollar, so the parts of a total can be a few of those out. */
const PLACES = 4;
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

  it("comes to the same total by model as by account", async () => {
    const client = createOperatorClient({ env: { MOCK_ONLY: "1" }, provider: createMockProvider(), pricing: { creditsPerUsd: 100, default: 1 } });
    const accounts = [...new Set((await client.listJobs(500)).data.map((job) => job.actor_id))].map((id) => ({ id, name: id }));
    const summary = (await client.getCostSummary(30)).data;
    const byAccount = costsByAccount(accounts, (await client.getAccountCosts(accounts.map(({ id }) => id), 30)).data, markup);
    const sum = (rows: ReadonlyArray<{ spent: number; revenue: number | null }>, key: "spent" | "revenue") => rows.reduce((total, row) => total + (row[key] ?? 0), 0);
    const whole = costFigures(summary.by_app, markup);
    for (const rows of [costsByApp(summary, markup), byAccount]) {
      expect(sum(rows, "spent")).toBeCloseTo(whole.spent, PLACES);
      expect(sum(rows, "revenue")).toBeCloseTo(whole.revenue ?? 0, PLACES);
    }
  });

  it("tells what customers ran apart from what the instance ran for itself, and loses nothing between them", async () => {
    const pricing = { creditsPerUsd: 100, default: 1.3 };
    const all = createOperatorClient({ env: { MOCK_ONLY: "1" }, provider: createMockProvider(), pricing });
    const whole = costFigures((await all.getCostSummary(30)).data.by_app, markup);
    expect(costFigures((await all.getSales(30)).data.sold.by_app, markup).spent).toBeCloseTo(whole.spent, PLACES);

    const client = createOperatorClient({ env: { MOCK_ONLY: "1" }, provider: createMockProvider(), pricing, customers: async () => ({ except: ["usr_demo_sam", "usr_demo_priya"] }) });
    const { sold, own } = (await client.getSales(30)).data;
    const shared = ((await client.listSharedApiKeys()).data ?? []).map((key) => key.account_id);
    const ids = ["usr_demo_sam", "usr_demo_priya", ...shared];
    const costs = (await client.getAccountCosts(ids, 30)).data;
    const theirs = ids.reduce((total, id) => total + costFigures(costs[id]?.by_app ?? {}, null).spent, 0);
    expect(theirs).toBeGreaterThan(0);
    expect(costFigures(own.by_app, null).spent).toBeCloseTo(theirs, PLACES);
    expect(costFigures(sold.by_app, null).spent).toBeCloseTo(whole.spent - theirs, PLACES);
    expect(sold.jobs_with_cost + own.jobs_with_cost).toBe((await client.getCostSummary(30)).data.jobs_with_cost);

    // The team's jobs are a cost like any other, and earn nothing.
    const all30 = (await client.getSales(30)).data.all;
    const figures = costFigures(all30.by_app, markup, sold.by_app);
    expect(figures.spent).toBeCloseTo(whole.spent, PLACES);
    expect(figures.revenue).toBeCloseTo(costFigures(sold.by_app, markup).revenue ?? 0, PLACES);
    expect(costsByApp(all30, markup, sold).reduce((total, row) => total + (row.margin ?? 0), 0)).toBeCloseTo(figures.margin ?? 0, PLACES);

    // Home's revenue and the people it counts are customers', and its cost is everyone's.
    const [mine, everyone] = [(await client.getOverview()).data, (await all.getOverview()).data];
    const sum = (stats: typeof mine) => stats.series.reduce((total, day) => total + day.revenue_usd, 0);
    expect(sum(mine)).toBeLessThan(sum(everyone));
    expect(mine.wholesale_usd).toBeCloseTo(everyone.wholesale_usd, PLACES);
    expect(mine.active_users).toBeLessThan(everyone.active_users);
  });

  it("counts only a backend's own customers where nobody signs in to buy", async () => {
    const client = createOperatorClient({ env: { MOCK_ONLY: "1" }, provider: createMockProvider(), pricing: { creditsPerUsd: 100, default: 1 }, customers: async () => ({ only: ["usr_demo_ines"] }) });
    const ines = (await client.getAccountCosts(["usr_demo_ines"], 30)).data.usr_demo_ines;
    expect(costFigures((await client.getSales(30)).data.sold.by_app, null).spent).toBeCloseTo(costFigures(ines?.by_app ?? {}, null).spent, PLACES);
  });

  it("leaves out an account that ran nothing, and puts the most spent first", () => {
    const summary = (usd: string, jobs: number) => ({ start: "", end: "", by_class: {} as never, jobs_with_cost: jobs, jobs_pending: 0, by_app: jobs ? { "livepeer/chat": { delivered: fees(usd, jobs) } } : {} });
    const rows = costsByAccount([{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }, { id: "d", name: "D" }], { a: summary("1", 1), b: summary("0", 0), c: summary("2", 1), d: null }, null);
    expect(rows.map(({ id }) => id)).toEqual(["c", "a"]);
  });
});

describe("an app's own customers", () => {
  const cost = (account_id: string, customer: string | null, cost_usd: number, jobs = 1) => ({ account_id, customer, jobs, cost_usd, failed_usd: 0, pending: 0 });

  it("are each a line, with the key they came through and no revenue", () => {
    const rows = costsByCustomer([cost("shared-key-site", "team-1", 1), cost("shared-key-app", "team-1", 3), cost("shared-key-gone", "team-9", 2)], { "shared-key-site": "Website", "shared-key-app": "Postcard" });
    expect(rows.map(({ name, through, spent, revenue }) => [name, through?.app, spent, revenue])).toEqual([["team-1", "Postcard", 3, null], ["team-9", "Shared key", 2, null], ["team-1", "Website", 1, null]]);
    expect(new Set(rows.map(({ id }) => id)).size).toBe(3);
  });

  it("leave a line for what named nobody only where the key named others, and none for what cost nothing", () => {
    const rows = costsByCustomer([cost("shared-key-site", "team-1", 1), cost("shared-key-site", null, 2), cost("shared-key-nightly", null, 9), cost("shared-key-site", "team-2", 0, 0)], {});
    expect(rows.map(({ name, through }) => [name, through?.customer])).toEqual([["No customer named", null], ["team-1", "team-1"]]);
  });
});
