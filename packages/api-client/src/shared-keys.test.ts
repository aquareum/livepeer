import { afterEach, describe, expect, it, vi } from "vitest";

import { createApiKeys, memoryApiKeyStore } from "./api-keys";
import { isSharedAccount } from "./shared-account";
import { memoryBuilderKeys } from "./builder-access";
import { createOperatorClient } from "./operator";
import { createBatteriesProvider } from "./provider/batteries";
import { createMockProvider } from "./provider/mock";

const usd = (amount: string) => ({ amount, currency: "USD" });
const pricing = { creditsPerUsd: 100, default: 1 };
const engine = { url: "https://engine.example", reader: "lpk_reader", admin: "lpk_admin" };

/** An engine with $500 of funding, $100 of it free, that answers as the pinned version does. */
function engineWith(refuse: { keys?: boolean } = {}) {
  const calls: Array<{ what: string; token: string | null; body: Record<string, unknown> }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: URL | string, init?: RequestInit) => {
      const { pathname } = new URL(String(url));
      const method = init?.method ?? "GET";
      if (method === "POST") calls.push({ what: pathname.replace(/shared-key-\w+/, "ACCOUNT"), token: new Headers(init?.headers).get("authorization"), body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {} });
      if (pathname === "/v1/clearinghouse/grant") return Response.json({ tenant_id: "tenant_test", name: "Test", status: "active", total: usd("500"), unallocated: usd("100"), spent: usd("0"), allocated_unspent: usd("400") });
      if (pathname === "/v1/allowance") return calls.some((call) => call.what.endsWith("/allocation")) ? Response.json({ allocation_id: "alc_1", status: "active", granted: usd("40.00"), spent: usd("0"), available: usd("40.00") }) : Response.json({}, { status: 404 });
      if (pathname === "/v1/keys") return refuse.keys ? Response.json({ error: "refused" }, { status: 403 }) : Response.json({ key: { key_id: "key_1" }, token: "lpk_account", replayed: false }, { status: 201 });
      if (pathname.endsWith("/allocation")) return Response.json({}, { status: 201 });
      return pathname.startsWith("/v1/keys/") ? new Response(null, { status: 204 }) : Response.json({});
    }),
  );
  return calls;
}

function instanceOn(builderKeys = memoryBuilderKeys()) {
  const apiKeys = createApiKeys({ store: memoryApiKeyStore(), hash: (token) => token });
  return { apiKeys, builderKeys, client: createOperatorClient({ engine, provider: createBatteriesProvider(engine), env: {}, pricing, apiKeys, builderKeys }) };
}

describe("a shared key on the engine", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("has an account of its own, with a budget and an engine key, made with the admin token", async () => {
    const calls = engineWith();
    const { apiKeys, builderKeys, client } = instanceOn();
    const { data: made, source } = await client.createSharedApiKey({ label: " Website ", budget: usd("40.00"), madeBy: "usr_sam" });
    expect(source).toBe("live");
    expect(made).toMatchObject({ label: "Website", made_by: "usr_sam", status: "active" });
    expect(isSharedAccount(made.account_id)).toBe(true);
    expect(calls.map(({ what }) => what)).toEqual(["/v1/clearinghouse/actors/ACCOUNT/allocation", "/v1/keys"]);
    expect(calls.every(({ token }) => token === "Bearer lpk_admin")).toBe(true);
    expect(calls[0]?.body).toMatchObject({ amount: usd("40.00") });
    expect(calls[1]?.body).toMatchObject({ actor_id: made.account_id, kind: "actor" });
    // The key acts as that account, and its jobs are paid for with the engine key kept for it.
    expect(await apiKeys.verify(made.secret)).toMatchObject({ user_id: made.account_id, status: "active" });
    expect((await builderKeys.get(made.account_id))?.token).toBe("lpk_account");
  });

  it("is on the shared list and nobody's own, and outlives whoever made it", async () => {
    engineWith();
    const { apiKeys, client } = instanceOn();
    const { data: made } = await client.createSharedApiKey({ label: "Website", budget: usd("40.00"), madeBy: "usr_sam" });
    expect(await apiKeys.listAll()).toEqual([]);
    await apiKeys.hold("usr_sam");
    expect(await apiKeys.verify(made.secret)).toMatchObject({ status: "active" });
    await apiKeys.forget("usr_sam");
    expect((await client.listSharedApiKeys()).data).toMatchObject([{ id: made.id, status: "active", made_by: null }]);
  });

  it("gives its budget back and ends its engine key when it is revoked", async () => {
    const calls = engineWith();
    const { apiKeys, builderKeys, client } = instanceOn();
    const { data: made } = await client.createSharedApiKey({ label: "Website", budget: usd("40.00"), madeBy: "usr_sam" });
    calls.length = 0;
    expect((await client.revokeSharedApiKey(made.id)).data).toMatchObject({ status: "revoked" });
    expect(calls.map(({ what }) => what)).toEqual(["/v1/keys/key_1/revoke", "/v1/clearinghouse/actors/ACCOUNT/allocation/revoke"]);
    expect(await apiKeys.verify(made.secret)).toBeNull();
    expect(await builderKeys.get(made.account_id)).toBeNull();
    // A second time has nothing left to end.
    calls.length = 0;
    await client.revokeSharedApiKey(made.id);
    expect(calls).toEqual([]);
  });

  it("revokes nobody's own key", async () => {
    engineWith();
    const { apiKeys, client } = instanceOn();
    const own = await apiKeys.create({ userId: "usr_sam", label: "Laptop" });
    expect((await client.revokeSharedApiKey(own.id)).data).toBeNull();
    expect(await apiKeys.verify(own.secret)).not.toBeNull();
  });

  it("isn't made when the funding hasn't that much left, or the name or budget is no good", async () => {
    const calls = engineWith();
    const { client } = instanceOn();
    await expect(client.createSharedApiKey({ label: "Website", budget: usd("100.01"), madeBy: "usr_sam" })).rejects.toThrow("isn't that much funding");
    await expect(client.createSharedApiKey({ label: " ", budget: usd("1"), madeBy: "usr_sam" })).rejects.toThrow("name");
    await expect(client.createSharedApiKey({ label: "Website", budget: usd("0"), madeBy: "usr_sam" })).rejects.toThrow("budget");
    expect(calls.filter(({ what }) => !what.endsWith("/revoke"))).toEqual([]);
  });

  it("gives the budget back when the engine then refuses it a key", async () => {
    const calls = engineWith({ keys: true });
    const { client } = instanceOn();
    await expect(client.createSharedApiKey({ label: "Website", budget: usd("40.00"), madeBy: "usr_sam" })).rejects.toThrow("admin token");
    expect(calls.at(-1)?.what).toBe("/v1/clearinghouse/actors/ACCOUNT/allocation/revoke");
    expect((await client.listSharedApiKeys()).data).toEqual([]);
  });

  it("isn't offered where a budget can't be given", async () => {
    engineWith();
    const apiKeys = createApiKeys({ store: memoryApiKeyStore(), hash: (token) => token });
    const client = createOperatorClient({ engine, provider: createMockProvider(), env: {}, pricing, apiKeys, builderKeys: memoryBuilderKeys() });
    expect((await client.listSharedApiKeys()).data).toBeNull();
    await expect(client.createSharedApiKey({ label: "Website", budget: usd("1"), madeBy: "usr_sam" })).rejects.toThrow();
  });
});

describe("shared keys on sample data", () => {
  it("have spent what their jobs cost", async () => {
    const client = createOperatorClient({ provider: createMockProvider(), env: { MOCK_ONLY: "1" }, pricing });
    const keys = (await client.listSharedApiKeys()).data ?? [];
    expect(keys.map(({ label }) => label)).toEqual(["Nightly renders", "Website backend"]);
    const costs = (await client.getAccountCosts(keys.map(({ account_id: id }) => id), 30)).data;
    for (const { account_id: id } of keys) {
      const ran = Object.values(costs[id]?.by_class ?? {}).reduce((total, fees) => total + Number(fees.fee_usd), 0);
      expect(Number((await client.provider.budgets.getAllocation(id))?.spent.amount)).toBeCloseTo(ran, 1);
    }
  });

  it("take their budget out of the funding and give the rest back", async () => {
    const client = createOperatorClient({ provider: createMockProvider(), env: { MOCK_ONLY: "1" }, pricing });
    const allocated = async () => (await client.provider.budgets.listGrants()).reduce((total, grant) => total + Number(grant.allocated.amount), 0);
    const before = await allocated();
    const { data: made } = await client.createSharedApiKey({ label: "Trial", budget: usd("25.00"), madeBy: "usr_demo_sam" });
    expect(await allocated()).toBeCloseTo(before + 25);
    await client.revokeSharedApiKey(made.id);
    expect(await allocated()).toBeCloseTo(before);
  });
});
