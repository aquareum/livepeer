import { afterEach, describe, expect, it, vi } from "vitest";

import { createBuilderAccess, memoryBuilderKeys, type BuilderAccessOptions } from "./builder-access";
import { EngineError } from "./live/engine";
import type { Allocation, Grant } from "./provider/types";

const usd = (amount: string) => ({ amount, currency: "USD" });
const allocation = (userId: string, status: Allocation["status"] = "active"): Allocation => ({ id: `alloc_${userId}`, grant_id: "grant_new", user_id: userId, status, granted: usd("2.00"), spent: usd("0"), available: usd("2.00") });
const grant: Grant = { id: "grant_new", label: "New accounts", funded: usd("500"), allocated: usd("0"), spent: usd("0"), created_at: "2026-11-28T00:00:00Z" };

/** An engine with one grant: it provisions actors, issues keys, and accepts the keys it has issued. */
function engine(extra: { adminIsAdmin?: boolean; grants?: Grant[] } = {}) {
  const allocations = new Map<string, Allocation>();
  const issued: Array<{ actor: string; token: string; authorization: string | null }> = [];
  const revoked = new Set<string>();
  const provisioned: Array<{ userId: string; grantId: string; amount: string }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: URL | string, init?: RequestInit) => {
      const path = new URL(String(url)).pathname;
      const authorization = new Headers(init?.headers).get("authorization");
      // The tenant is read from its grant before the first key is issued, since issuing a key has to name it.
      if (path === "/v1/clearinghouse/grant") return Response.json({ tenant_id: "tenant_test", name: "Test", status: "active", total: usd("500"), unallocated: usd("500"), spent: usd("0"), allocated_unspent: usd("0") });
      if (path === "/v1/keys" && init?.method === "POST") {
        if (extra.adminIsAdmin === false) return Response.json({ error: "admin.keys requires an admin credential" }, { status: 403 });
        const body = JSON.parse(String(init.body)) as { actor_id: string; kind: string; tenant_id: string };
        if (body.tenant_id !== "tenant_test") return Response.json({ error: "tenant_id is required" }, { status: 422 });
        const token = `lpk_${body.actor_id}_${issued.length + 1}`;
        issued.push({ actor: body.actor_id, token, authorization });
        return Response.json({ key: { key_id: `key_${issued.length}`, kind: body.kind, actor_id: body.actor_id }, token, replayed: false }, { status: 201 });
      }
      if (path === "/v1/jobs") {
        const token = authorization?.replace("Bearer ", "") ?? "";
        return issued.some((entry) => entry.token === token) && !revoked.has(token) ? Response.json([]) : Response.json({ error: "unknown key" }, { status: 401 });
      }
      if (/^\/v1\/keys\/[^/]+\/revoke$/.test(path) && init?.method === "POST") return new Response(null, { status: 204 });
      return new Response(null, { status: 404 });
    }),
  );
  const budgets: BuilderAccessOptions["budgets"] = {
    listGrants: async () => extra.grants ?? [grant],
    getAllocation: async (userId) => allocations.get(userId) ?? null,
    async provisionAllocation({ userId, grantId, amount }) {
      if (extra.adminIsAdmin === false) throw new EngineError(403, "refused");
      if (grantId !== grant.id) throw new EngineError(404, "no such grant");
      provisioned.push({ userId, grantId, amount: amount.amount });
      const made = allocation(userId);
      allocations.set(userId, made);
      return made;
    },
  };
  return { budgets, allocations, issued, revoked, provisioned };
}

const access = (world: ReturnType<typeof engine>, extra: Partial<BuilderAccessOptions> = {}) =>
  createBuilderAccess({ engine: { url: "https://engine.example", reader: "lpk_reader", admin: "lpk_admin" }, budgets: world.budgets, store: memoryBuilderKeys(), newAccounts: { grantId: "grant_new", allowance: usd("2.00") }, ...extra });

describe("a person's engine key at sign-in", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("makes their builder account and key the first time, with the admin token", async () => {
    const world = engine();
    const result = await access(world).keyFor({ id: "usr_new" });
    expect(result).toEqual({ ok: true, token: "lpk_usr_new_1", issued: true });
    expect(world.provisioned).toEqual([{ userId: "usr_new", grantId: "grant_new", amount: "2.00" }]);
    expect(world.issued).toMatchObject([{ actor: "usr_new", authorization: "Bearer lpk_admin" }]);
  });

  it("gives back the same key the next time, and asks the engine for nothing new", async () => {
    const world = engine();
    const keys = access(world);
    await keys.keyFor({ id: "usr_back" });
    expect(await keys.keyFor({ id: "usr_back" })).toEqual({ ok: true, token: "lpk_usr_back_1", issued: false });
    expect(world.provisioned).toHaveLength(1);
    expect(world.issued).toHaveLength(1);
  });

  it("issues a key without a second allowance for someone the engine already has an account for", async () => {
    const world = engine();
    world.allocations.set("usr_known", allocation("usr_known"));
    expect(await access(world).keyFor({ id: "usr_known" })).toMatchObject({ ok: true, issued: true });
    expect(world.provisioned).toHaveLength(0);
  });

  it("replaces a key the engine no longer accepts, such as after the engine was rebuilt", async () => {
    const world = engine();
    const keys = access(world);
    await keys.keyFor({ id: "usr_back" });
    world.revoked.add("lpk_usr_back_1");
    expect(await keys.keyFor({ id: "usr_back" })).toEqual({ ok: true, token: "lpk_usr_back_2", issued: true });
    expect(world.provisioned).toHaveLength(1);
  });

  it("keeps a key it couldn't ask the engine about", async () => {
    const world = engine();
    const keys = access(world);
    await keys.keyFor({ id: "usr_back" });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("down"))));
    expect(await keys.keyFor({ id: "usr_back" })).toEqual({ ok: true, token: "lpk_usr_back_1", issued: false });
  });

  it("issues nothing to someone whose allocation the operator paused", async () => {
    const world = engine();
    world.allocations.set("usr_paused", allocation("usr_paused", "paused"));
    expect(await access(world).keyFor({ id: "usr_paused" })).toMatchObject({ ok: false, problem: "allocation_inactive" });
    expect(world.issued).toHaveLength(0);
  });

  it("names a refused admin token", async () => {
    const world = engine({ adminIsAdmin: false });
    const result = await access(world).keyFor({ id: "usr_new" });
    expect(result).toMatchObject({ ok: false, problem: "admin_refused" });
    expect(result.ok ? "" : result.detail).toMatch(/ENGINE_ADMIN_TOKEN.*must be an admin key/);
    const none = createBuilderAccess({ engine: { url: "https://engine.example" }, budgets: world.budgets, store: memoryBuilderKeys(), newAccounts: null });
    expect(await none.keyFor({ id: "usr_new" })).toMatchObject({ ok: false, problem: "admin_refused" });
  });

  it("names a missing grant setting, and a grant the engine doesn't have", async () => {
    const world = engine();
    expect(await access(world, { newAccounts: null }).keyFor({ id: "usr_new" })).toMatchObject({ ok: false, problem: "no_grant" });
    expect(await access(world, { newAccounts: { grantId: "grant_gone", allowance: usd("2.00") } }).keyFor({ id: "usr_new" })).toMatchObject({ ok: false, problem: "grant_refused" });
    expect(world.issued).toHaveLength(0);
  });

  it("forgets a deleted account's key: revoked on the engine, gone from the instance", async () => {
    const world = engine();
    const store = memoryBuilderKeys();
    const keys = access(world, { store });
    await keys.keyFor({ id: "usr_leaving" });
    const calls = vi.mocked(fetch).mock.calls.length;
    await keys.forget({ id: "usr_leaving" });
    expect(String(vi.mocked(fetch).mock.calls[calls]?.[0])).toBe("https://engine.example/v1/keys/key_1/revoke");
    expect(await store.get("usr_leaving")).toBeNull();
  });

  it("says whether a new sign-in could be given a key, without changing anything", async () => {
    const world = engine();
    expect(await access(world).check()).toEqual({ ok: true, detail: "each new person starts with 2.00 USD from “New accounts”" });
    expect(await access(world, { newAccounts: null }).check()).toMatchObject({ ok: false, problem: "no_grant" });
    expect(await access(engine({ grants: [] })).check()).toMatchObject({ ok: false, problem: "grant_refused" });
    expect(world.provisioned).toHaveLength(0);
    expect(world.issued).toHaveLength(0);
  });
});
