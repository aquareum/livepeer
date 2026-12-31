import { memoryCustomerJobs, type CustomerJob, type CustomerJobStore } from "@livepeer/api-client";
import { eq, schema } from "@livepeer/db";
import { testDatabase } from "@livepeer/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { postgresCustomerJobs } from "./postgres";

const at = (hour: number): string => new Date(Date.UTC(2027, 0, 4, hour)).toISOString();
const kept = (id: string, extra: Partial<CustomerJob> = {}): CustomerJob => ({ id, job_id: `job_${id}`, account_id: "shared-key-site", customer: "team-1", app: "text-to-video", created_at: at(9), cost_usd: null, failed_usd: 0, check_at: at(9), ...extra });
const day = { from: new Date(at(0)), until: new Date(at(23)) };

let database: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => {
  database = await testDatabase();
});
afterAll(() => database.close());

const fresh: Array<[string, () => Promise<CustomerJobStore>]> = [
  ["Postgres", async () => {
    await database.db.delete(schema.customerJobs);
    return postgresCustomerJobs(database.db);
  }],
  ["memory", async () => memoryCustomerJobs()],
];

describe.each(fresh)("customers' jobs over %s", (_kind, open) => {
  let store: CustomerJobStore;
  beforeEach(async () => {
    store = await open();
  });

  it("keeps a job once, however often it is added", async () => {
    await store.add(kept("a"));
    await store.add(kept("a", { customer: "team-2" }));
    expect(await store.due(new Date(at(10)), 10)).toEqual([kept("a")]);
  });

  it("says which are due, the longest due first, and no more than asked for", async () => {
    await store.add(kept("late", { check_at: at(8) }));
    await store.add(kept("later", { check_at: at(7) }));
    await store.add(kept("tomorrow", { check_at: at(22) }));
    await store.add(kept("final", { check_at: null, cost_usd: 1 }));
    expect((await store.due(new Date(at(10)), 10)).map(({ id }) => id)).toEqual(["later", "late"]);
    expect(await store.due(new Date(at(10)), 1)).toHaveLength(1);
  });

  it("changes only what it is given, and removes", async () => {
    await store.add(kept("a", { job_id: null }));
    await store.change("a", { job_id: "job_9", check_at: at(8) });
    expect(await store.due(new Date(at(10)), 10)).toEqual([kept("a", { job_id: "job_9", check_at: at(8) })]);
    await store.change("a", { cost_usd: 0.25, failed_usd: 0.05, check_at: null });
    expect((await store.costs(day)).customers).toEqual([{ account_id: "shared-key-site", customer: "team-1", jobs: 1, cost_usd: 0.25, failed_usd: 0.05, pending: 0 }]);
    await store.remove("a");
    expect(await store.costs(day)).toEqual({ customers: [], since: null });
  });

  it("adds up each key's customers, most spent first, and counts apart what isn't final", async () => {
    await store.add(kept("a", { cost_usd: 0.5 }));
    await store.add(kept("b", { cost_usd: 0.25, failed_usd: 0.25 }));
    await store.add(kept("c"));
    await store.add(kept("d", { customer: "team-2", cost_usd: 2 }));
    await store.add(kept("e", { customer: null, cost_usd: 0 }));
    // The same id from another app is another customer.
    await store.add(kept("f", { account_id: "shared-key-app", cost_usd: 0.1 }));
    await store.add(kept("before", { created_at: new Date(Date.UTC(2027, 0, 1)).toISOString(), cost_usd: 9 }));
    const all = await store.costs(day);
    expect(all.customers).toEqual([
      { account_id: "shared-key-site", customer: "team-2", jobs: 1, cost_usd: 2, failed_usd: 0, pending: 0 },
      { account_id: "shared-key-site", customer: "team-1", jobs: 2, cost_usd: 0.75, failed_usd: 0.25, pending: 1 },
      { account_id: "shared-key-app", customer: "team-1", jobs: 1, cost_usd: 0.1, failed_usd: 0, pending: 0 },
      { account_id: "shared-key-site", customer: null, jobs: 0, cost_usd: 0, failed_usd: 0, pending: 0 },
    ]);
    expect(all.since).toBe(new Date(Date.UTC(2027, 0, 1)).toISOString());
    expect(await store.costs({ ...day, accountId: "shared-key-app" })).toMatchObject({ customers: [{ cost_usd: 0.1 }], since: at(9) });
  });

  it("counts a job from the first moment and not one at the last", async () => {
    await store.add(kept("first", { cost_usd: 1, created_at: at(1) }));
    await store.add(kept("last", { cost_usd: 2, created_at: at(2) }));
    expect((await store.costs({ from: new Date(at(1)), until: new Date(at(2)) })).customers).toMatchObject([{ cost_usd: 1 }]);
  });

  it("says who jobs were for, leaving out the ones that named nobody", async () => {
    await store.add(kept("a"));
    await store.add(kept("b", { customer: null }));
    expect(await store.customersOf(["job_a", "job_b", "job_c"])).toEqual({ job_a: "team-1" });
    expect(await store.customersOf([])).toEqual({});
  });

  it("forgets one customer of one key, and keeps what they cost", async () => {
    await store.add(kept("a", { cost_usd: 1 }));
    await store.add(kept("b", { cost_usd: 1, customer: "team-2" }));
    await store.add(kept("c", { cost_usd: 1, account_id: "shared-key-app" }));
    expect(await store.forget("shared-key-site", "team-1")).toBe(1);
    expect(await store.customersOf(["job_a", "job_b", "job_c"])).toEqual({ job_b: "team-2", job_c: "team-1" });
    expect((await store.costs({ ...day, accountId: "shared-key-site" })).customers.reduce((sum, { cost_usd }) => sum + cost_usd, 0)).toBe(2);
    expect(await store.forget("shared-key-site", "team-1")).toBe(0);
  });
});

describe("forgetting a customer in Postgres", () => {
  it("takes the id out of what was asked for too", async () => {
    const { db } = database;
    const request = { kind: "image", app: "text-to-image", prompt: "A lighthouse", customer: "team-1" };
    const row = { app: "text-to-image", submission: {}, inputs: [], profile: "openai.images.v1", state: "queued", createdAt: new Date() };
    await db.insert(schema.generations).values([
      { ...row, id: "gen_theirs", userId: "shared-key-site", request },
      { ...row, id: "gen_other", userId: "shared-key-app", request },
    ] as unknown as Array<typeof schema.generations.$inferInsert>);
    await postgresCustomerJobs(db).forget("shared-key-site", "team-1");
    const requestOf = async (id: string) => (await db.select().from(schema.generations).where(eq(schema.generations.id, id)))[0]?.request;
    expect(await requestOf("gen_theirs")).not.toHaveProperty("customer");
    expect(await requestOf("gen_other")).toHaveProperty("customer", "team-1");
  });
});
