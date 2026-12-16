import { describe, expect, it } from "vitest";

import { createApiClient, createMockProvider, createOperatorClient } from "../index";
import { mockCustomers } from "./mock-customers";

const usd = (amount: string) => ({ amount, currency: "USD" });

describe("customers an owner's backend makes", () => {
  it("are one for one id, however often they are asked for", async () => {
    const customers = mockCustomers();
    const first = await customers.upsert({ external_id: "acct_new", name: "Copperline" });
    const again = await customers.upsert({ external_id: "acct_new", email: "ops@copperline.example.test" });
    expect(again).toMatchObject({ id: first.id, name: "Copperline", email: "ops@copperline.example.test" });
    expect((await customers.list()).filter((customer) => customer.external_id === "acct_new")).toHaveLength(1);
    await expect(customers.upsert({ external_id: "two words" })).rejects.toThrow("no spaces");
  });

  it("can have a limit, though never one under what they have spent, and can have it taken away", async () => {
    const customers = mockCustomers();
    const [customer] = await customers.list();
    expect(Number(customer!.spent.amount)).toBeGreaterThan(0);
    await expect(customers.setLimit(customer!.id, usd("0.01"))).rejects.toThrow("already spent");
    expect((await customers.setLimit(customer!.id, usd("500.00"))).limit).toEqual(usd("500.00"));
    expect((await customers.setLimit(customer!.id, null)).limit).toBeNull();
  });

  it("are counted by what each one ran", async () => {
    const customers = mockCustomers();
    for (const customer of await customers.list()) {
      const usage = await customers.listUsage(customer.id, 100);
      expect(usage).toHaveLength(customer.jobs);
      expect(usage.reduce((total, entry) => total + Number(entry.wholesale.amount), 0)).toBeCloseTo(Number(customer.spent.amount), 2);
    }
  });

  it("have the same jobs, at the same cost, in the engine's list as on their own page", async () => {
    const operator = createOperatorClient({ env: { MOCK_ONLY: "1" }, provider: createMockProvider(), pricing: { creditsPerUsd: 100, default: 1 } });
    const [customer] = await operator.provider.customers.list();
    const own = await operator.provider.customers.listUsage(customer!.id, 5);
    const listed = (await operator.listJobs(500)).data.filter((job) => job.actor_id === customer!.id).slice(0, 5);
    expect(listed.map((job) => job.id)).toEqual(own.map((entry) => entry.id));
    const costs = (await operator.listJobCosts(listed.map((job) => job.id))).data;
    expect(listed.map((job) => costs[job.id]?.fees.fee_usd)).toEqual(own.map((entry) => entry.wholesale.amount));
  });

  it("show a key once, and keep it listed when it is revoked", async () => {
    const customers = mockCustomers();
    const customer = await customers.upsert({ external_id: "acct_keys" });
    const { key, secret } = await customers.createKey(customer.id, "Staging");
    expect(secret.startsWith(key.prefix)).toBe(true);
    expect(JSON.stringify(await customers.listKeys(customer.id))).not.toContain(secret);
    expect((await customers.revokeKey(customer.id, key.id)).revoked_at).not.toBeNull();
    expect(await customers.listKeys(customer.id)).toHaveLength(1);
  });
});

describe("a person's own jobs", () => {
  it("are theirs alone, newest first, and name nobody", async () => {
    const clientFor = (id: string, name: string) => createApiClient({ env: { MOCK_ONLY: "1" }, provider: createMockProvider(), user: { id, name } });
    const adam = (await clientFor("usr_demo_adam", "Adam Soffer").listJobs(100)).data;
    const priya = (await clientFor("usr_demo_priya", "Priya Raman").listJobs(100)).data;
    expect(adam.length).toBeGreaterThan(0);
    expect(adam.some((job) => priya.some((other) => other.id === job.id))).toBe(false);
    expect(adam.map((job) => job.created_at)).toEqual([...adam.map((job) => job.created_at)].sort().reverse());
    expect(adam.every((job) => !("actor_id" in job))).toBe(true);
  });
});
