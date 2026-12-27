import { afterEach, describe, expect, it, vi } from "vitest";

import { createApiClient, createMockProvider } from "./index";

const ENGINE = { url: "http://engine.test" };
const OWNER_PAYS = { creditsPerUsd: 100, default: 1, inDollars: true };
const fees = (fee_usd: string, row_count: number) => ({ fee_eth: "0", fee_usd, row_count });
const job = (id: string, app: string, state: string) => ({ id, app, state, failure: null, mode: "immediate", created_at: "2026-12-26T09:00:00Z", started_at: null, completed_at: "2026-12-26T09:00:06Z" });

/** An engine that knows one account's costs and jobs. */
function engine(): Array<{ path: string; authorization: string | null }> {
  const calls: Array<{ path: string; authorization: string | null }> = [];
  const costs: Record<string, unknown> = {
    // Paid in ether, so a hair over the $0.024 it was asked at.
    job_picture: { status: "observed", fees: { fee_usd: "0.024024846595358728" } },
    job_paid_and_failed: { status: "observed", fees: { fee_usd: "0.15" } },
    job_refused: { status: "none", fees: { fee_usd: null } },
    job_settling: { status: "pending", fees: { fee_usd: null } },
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: URL | string, init?: RequestInit) => {
      const url = new URL(String(input));
      calls.push({ path: `${url.pathname}${url.search}`, authorization: new Headers(init?.headers).get("authorization") });
      if (url.pathname === "/v1/costs/summary") {
        return Response.json({
          start: "1970-01-01T00:00:00Z",
          end: "2026-12-26T10:00:00Z",
          by_class: {},
          jobs_with_cost: 3,
          jobs_pending: 1,
          by_app: { "text-to-image": { delivered: fees("0.024", 1), pending: fees("0.024", 1) }, "text-to-video": { failed_after_payment: fees("0.15", 1) } },
        });
      }
      if (url.pathname === "/v1/jobs") return Response.json([job("job_settling", "text-to-image", "succeeded"), job("job_refused", "text-to-image", "failed"), job("job_paid_and_failed", "text-to-video", "failed"), job("job_picture", "text-to-image", "succeeded")]);
      const id = url.pathname.split("/")[3] ?? "";
      return costs[id] ? Response.json(costs[id]) : new Response(null, { status: 404 });
    }),
  );
  return calls;
}

const client = (pricing: { creditsPerUsd: number; default: number; inDollars?: boolean }) => createApiClient({ engine: ENGINE, builderKey: "lpk_sam", env: {}, provider: createMockProvider(), user: { id: "usr_sam", name: "Sam" }, pricing });

afterEach(() => vi.unstubAllGlobals());

describe("a person's own usage on the network", () => {
  it("is what the engine says they spent, read with their own key", async () => {
    const calls = engine();
    const usage = await client(OWNER_PAYS).getUsage();
    expect(usage.source).toBe("live");
    // To a tenth of a cent, and without the job still being settled.
    expect(usage.data.summary).toEqual({
      credits: 17.4,
      wholesale: { amount: "0.174000", currency: "USD" },
      jobs: 2,
      by_app: [{ app: "text-to-video", credits: 15, jobs: 1 }, { app: "text-to-image", credits: 2.4, jobs: 1 }],
    });
    expect(calls.every(({ authorization }) => authorization === "Bearer lpk_sam")).toBe(true);
    // Everything they have run, and not the engine's usual last thirty days.
    expect(calls.map(({ path }) => path)).toContain("/v1/costs/summary?start=1970-01-01T00%3A00%3A00Z");
  });

  it("lists their latest jobs with how each ended, leaving out what cost nothing", async () => {
    engine();
    const { entries } = (await client(OWNER_PAYS).getUsage()).data;
    expect(entries.map(({ id, status, credits }) => [id, status, credits])).toEqual([["job_settling", "pending", 0], ["job_paid_and_failed", "failed_after_payment", 15], ["job_picture", "delivered", 2.4]]);
    expect(entries[0]).toMatchObject({ user_id: "usr_sam", key_id: null });
  });

  it("is in whole credits, rounded up, where credits are sold", async () => {
    engine();
    expect((await client({ creditsPerUsd: 100, default: 1.5 }).getUsage()).data.summary).toMatchObject({ credits: 27, wholesale: { amount: "0.174000" } });
  });
});
