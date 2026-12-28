import { describe, expect, it, vi } from "vitest";

import { EngineUnreachable, createEngine } from "../src/engine";

const answering = (status: number, body?: unknown) => vi.fn<typeof fetch>(async () => new Response(body === undefined ? null : JSON.stringify(body), { status }));
const engine = (ask: typeof fetch) => createEngine({ url: "http://engine:8080", privateUrl: "http://engine:8081", token: "lpk_admin", fetch: ask });

describe("the engine", () => {
  it("is asked whose key a caller has at its public address, with that key", async () => {
    const ask = answering(200, { tenant_id: "tenant_1", name: "Acme" });
    expect(await engine(ask).tenantOf("lpk_caller")).toEqual({ id: "tenant_1", name: "Acme", freeUsdMicros: 0n });
    expect(String(ask.mock.calls[0]![0])).toBe("http://engine:8080/v1/clearinghouse/grant");
    expect(ask.mock.calls[0]![1]!.headers).toEqual({ Authorization: "Bearer lpk_caller" });
    expect(await engine(answering(403)).tenantOf("lpk_person")).toBeNull();
    await expect(engine(answering(500)).tenantOf("lpk_caller")).rejects.toBeInstanceOf(EngineUnreachable);
  });

  it("is asked to add funds at its private address, with the clearinghouse's own key", async () => {
    const ask = answering(204);
    expect(await engine(ask).addFunds("tenant/1", 50_000_000n, "ref")).toEqual({ kind: "added" });
    const [url, init] = ask.mock.calls[0]!;
    expect(String(url)).toBe("http://engine:8081/v1/clearinghouse/tenants/tenant%2F1/grant/top-up");
    expect(init!.headers).toMatchObject({ Authorization: "Bearer lpk_admin" });
    expect(JSON.parse(String(init!.body))).toEqual({ amount: { amount: "50.000000", currency: "USD" }, operation_ref: "ref" });
  });

  it.each([
    [409, "operation_in_progress", "later"],
    [502, "provider_outcome_unknown", "later"],
    [503, "provider_unavailable", "later"],
    [401, "not_authenticated", "later"],
    [409, "operation_conflict", "refused"],
    [404, "not_found", "refused"],
    [422, "validation_failed", "refused"],
  ])("answering %i %s means %s", async (status, code, kind) => {
    expect((await engine(answering(status, { code })).addFunds("tenant_1", 1n, "ref")).kind).toBe(kind);
  });

  it("adds a customer's credit to that account, and waits where the tenant's funds don't cover it yet", async () => {
    const ask = answering(409, { detail: "clearinghouse refused: insufficient unallocated grant balance" });
    expect((await engine(ask).addCredit("tenant_1", "a/person", 7_692_308n, "ref")).kind).toBe("later");
    expect(String(ask.mock.calls[0]![0])).toBe("http://engine:8081/v1/clearinghouse/tenants/tenant_1/actors/a%2Fperson/allocation/top-up");
  });

  it("knows a key that may give credit from one that only reads", async () => {
    expect(await engine(answering(200, { kind: "tenant_admin" })).givesCredit("lpk_admin")).toBe(true);
    expect(await engine(answering(200, { kind: "auditor" })).givesCredit("lpk_reader")).toBe(false);
    expect(await engine(answering(401)).givesCredit("lpk_none")).toBe(false);
  });

  it("not answering means later, since it may have been added", async () => {
    const ask = vi.fn<typeof fetch>(async () => {
      throw new TypeError("fetch failed");
    });
    expect((await engine(ask).addFunds("tenant_1", 1n, "ref")).kind).toBe("later");
  });

  it("reads what an account has left, and never guesses", async () => {
    const read = (body: unknown, status = 200) => engine(answering(status, body)).creditOf("tenant_1", "a/person");
    const record = { allocation_id: "alloc_1", label: "Jo", status: "active", credential_custody: "secret_store" };
    const allowance = (amount: string, status = "active") => ({ ...record, allowance: { status, available: { amount, currency: "USD" } } });
    expect(await read(allowance("3.8461541234"))).toEqual({ allocationId: "alloc_1", label: "Jo", state: "open", leftUsdMicros: 3_846_154n, keptElsewhere: false });
    expect(await read(allowance("-0.02", "exhausted"))).toMatchObject({ state: "open", leftUsdMicros: 0n });
    expect(await read(allowance("1", "paused"))).toMatchObject({ state: "paused" });
    expect(await read({ ...record, status: "revoked", allowance: null })).toMatchObject({ state: "revoked", leftUsdMicros: 0n });
    expect(await read({}, 404)).toBeNull();
    await expect(read({ ...record, allowance: null })).rejects.toBeInstanceOf(EngineUnreachable);
    await expect(read({}, 500)).rejects.toBeInstanceOf(EngineUnreachable);
  });

  it("ends an account's credit and gives it anew, with a label and a reference", async () => {
    const ask = answering(201, { status: "active" });
    await engine(ask).endCredit("tenant_1", "a/person");
    expect(await engine(ask).allotCredit("tenant_1", "a/person", 0n, "Jo", "ref")).toEqual({ kind: "added" });
    const base = "http://engine:8081/v1/clearinghouse/tenants/tenant_1/actors/a%2Fperson/allocation";
    expect(ask.mock.calls.map(([url]) => String(url))).toEqual([`${base}/revoke`, base]);
    expect(JSON.parse(String(ask.mock.calls[1]![1]!.body))).toEqual({ amount: { amount: "0.000000", currency: "USD" }, label: "Jo", operation_ref: "ref" });
    expect(await engine(answering(409, { code: "already_allotted" })).allotCredit("tenant_1", "a", 1n, "", "ref")).toEqual({ kind: "other" });
  });

  it("doesn't take a payment as added to credit that was ended", async () => {
    expect((await engine(answering(200, { status: "revoked" })).addCredit("tenant_1", "a", 1n, "ref")).kind).toBe("refused");
    expect((await engine(answering(200, { status: "active" })).addCredit("tenant_1", "a", 1n, "ref")).kind).toBe("added");
  });
});
