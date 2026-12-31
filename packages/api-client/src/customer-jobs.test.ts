import { afterEach, describe, expect, it, vi } from "vitest";

import { memoryCustomerJobs, runCustomerCostRound, settledCost, startedFor, type CustomerJob } from "./customer-jobs";
import type { EngineJobCost } from "./operator/types";
import { CUSTOMER_ID } from "./shared-account";

const NOW = Date.UTC(2027, 0, 4, 12);
const HOUR = 3600_000;
const iso = (ms: number): string => new Date(ms).toISOString();
const kept = (id: string, extra: Partial<CustomerJob> = {}): CustomerJob => ({ id, job_id: `job_${id}`, account_id: "shared-key-site", customer: "team-1", app: "text-to-video", created_at: iso(NOW - HOUR), cost_usd: null, failed_usd: 0, check_at: iso(NOW - 1), ...extra });
const fees = (usd: string | null) => ({ fee_wei: "1", fee_usd: usd });
const cost = (extra: Partial<Record<keyof EngineJobCost, unknown>> = {}): EngineJobCost => ({ status: "observed", fees: fees("0.5"), attempts: [{ cost_class: "delivered", fees: fees("0.5") }], ...extra }) as unknown as EngineJobCost;

/** An engine that answers for each job with its state and its cost. */
function engine(jobs: Record<string, { state: string; cost?: EngineJobCost }>) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    asked.push(`${url.pathname} ${new Headers(init?.headers).get("authorization")}`);
    const id = Object.keys(jobs).find((name) => url.pathname.includes(name));
    const found = id ? jobs[id] : undefined;
    if (!found) return Response.json({ error: { message: "No job" } }, { status: 404 });
    return Response.json(url.pathname.endsWith("/costs") || url.pathname.endsWith("/cost") ? found.cost : { id, state: found.state });
  });
  return asked;
}
afterEach(() => vi.unstubAllGlobals());

const round = (store: ReturnType<typeof memoryCustomerJobs>, extra: Partial<Parameters<typeof runCustomerCostRound>[0]> = {}) => {
  const said: string[] = [];
  return runCustomerCostRound({ store, engine: { url: "https://engine.test", reader: "reader" }, jobBehind: async () => null, report: (message) => said.push(message), now: () => NOW, ...extra }).then(() => said);
};
const row = async (store: ReturnType<typeof memoryCustomerJobs>, id: string) => (await store.due(new Date(NOW + 100 * 24 * HOUR), 100)).find((job) => job.id === id);

describe("what an app may call its customer", () => {
  it("is an id, without spaces", () => {
    for (const id of ["42", "team-1", "cus_9aF:eu", "a".repeat(128)]) expect(CUSTOMER_ID.test(id)).toBe(true);
    for (const id of ["", "Ada Lovelace", "a".repeat(129), "tab\t", "né"]) expect(CUSTOMER_ID.test(id)).toBe(false);
  });
});

describe("a job as it is first kept", () => {
  it("is only kept for a shared key", () => {
    const job = { id: "gen_1", job_id: null, customer: "team-1", app: "text-to-video" };
    expect(startedFor({ ...job, account_id: "usr_adam" }, NOW)).toBeNull();
    expect(startedFor({ ...job, account_id: "shared-key-site" }, NOW)).toMatchObject({ customer: "team-1", cost_usd: null, check_at: iso(NOW + 30_000) });
  });
});

describe("the engine's figure", () => {
  it("is kept once it is final, with what had nothing to show for it", () => {
    expect(settledCost(cost())).toEqual({ cost_usd: 0.5, failed_usd: 0 });
    expect(settledCost(cost({ attempts: [{ cost_class: "failed_after_payment", fees: fees("0.2") }, { cost_class: "delivered", fees: fees("0.3") }] }))).toEqual({ cost_usd: 0.5, failed_usd: 0.2 });
    expect(settledCost(cost({ status: "none", fees: fees(null), attempts: [] }))).toEqual({ cost_usd: 0, failed_usd: 0 });
  });
  it("isn't, while it is pending or has no dollars", () => {
    expect(settledCost(cost({ status: "pending" }))).toBeNull();
    expect(settledCost(cost({ fees: fees(null) }))).toBeNull();
  });
});

describe("a round", () => {
  it("keeps final costs, read with the reader token, and doesn't ask again", async () => {
    const asked = engine({ job_a: { state: "succeeded", cost: cost() } });
    const store = memoryCustomerJobs([kept("a")]);
    expect(await round(store)).toEqual([]);
    expect(asked.every((line) => line.endsWith("Bearer reader"))).toBe(true);
    expect((await store.costs({ from: new Date(0), until: new Date(NOW) })).customers).toMatchObject([{ cost_usd: 0.5, pending: 0 }]);
    expect(await row(store, "a")).toBeUndefined();
  });

  it("waits for a job that hasn't ended, longer the older it is", async () => {
    engine({ job_a: { state: "running" }, job_b: { state: "succeeded", cost: cost({ status: "pending" }) } });
    const store = memoryCustomerJobs([kept("a", { created_at: iso(NOW - 10_000) }), kept("b")]);
    await round(store);
    expect((await row(store, "a"))?.check_at).toBe(iso(NOW + 30_000));
    expect((await row(store, "b"))?.check_at).toBe(iso(NOW + HOUR / 2));
  });

  it("finds the job behind a generation, and drops one that never had any", async () => {
    engine({ job_9: { state: "succeeded", cost: cost() } });
    const store = memoryCustomerJobs([kept("found", { job_id: null }), kept("waiting", { job_id: null }), kept("gone", { job_id: null })]);
    await round(store, { jobBehind: async (id) => ({ found: "job_9", waiting: null })[id] });
    expect(await store.customersOf(["job_9"])).toEqual({ job_9: "team-1" });
    expect((await store.costs({ from: new Date(0), until: new Date(NOW) })).customers).toMatchObject([{ jobs: 1, pending: 1 }]);
    expect(await row(store, "gone")).toBeUndefined();
  });

  it("carries on past one it can't read, says so, and asks for it later", async () => {
    engine({ job_b: { state: "succeeded", cost: cost() } });
    const store = memoryCustomerJobs([kept("a"), kept("b")]);
    expect(await round(store)).toEqual(["the cost of 1 of 2 jobs couldn't be read, and is asked for again later"]);
    expect((await row(store, "a"))?.check_at).toBe(iso(NOW + HOUR / 2));
    expect(await row(store, "b")).toBeUndefined();
  });

  it("gives up after a month, and leaves the job among those not counted", async () => {
    engine({ job_a: { state: "running" } });
    const store = memoryCustomerJobs([kept("a", { created_at: iso(NOW - 31 * 24 * HOUR) })]);
    await round(store);
    expect(await row(store, "a")).toBeUndefined();
    expect((await store.costs({ from: new Date(0), until: new Date(NOW) })).customers).toMatchObject([{ pending: 1 }]);
  });
});
