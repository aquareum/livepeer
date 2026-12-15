import { afterEach, describe, expect, it, vi } from "vitest";

import { createApiClient } from "../index";
import { createMockProvider } from "./mock";
import { createPymthouseProvider, type PymthouseCatalogue } from "./pymthouse";
import { createPymthouseClient, createRouterTokens, PymthouseError, type PymthouseClient } from "./pymthouse-client";

const RETURN = { success: "https://app.example/settings/plan?checkout=success", cancel: "https://app.example/settings/plan?checkout=cancelled" };
const ROUTER = { url: "https://router.example" };
const CATALOGUE: PymthouseCatalogue = { packs: [{ priceUsd: 25, popular: true }, { priceUsd: 10 }], topUp: { minUsd: 0.5, maxUsd: 50_000 }, creditsPerUsd: 100 };

function fakeClient(): PymthouseClient & { checkouts: unknown[]; mints: string[] } {
  const checkouts: unknown[] = [];
  const mints: string[] = [];
  return {
    checkouts,
    mints,
    async mintRouterToken(externalUserId) {
      mints.push(externalUserId);
      return { token: `rt_${externalUserId}_${mints.length}`, expiresAt: Date.now() + 900_000 };
    },
    async registerPerson() {},
    async createTopUpCheckout(input) {
      checkouts.push(input);
      return { checkoutUrl: "https://checkout.stripe.example/cs_test", sessionId: "cs_test", amountUsdMicros: "25000000" };
    },
    async listPaymentMethods() {
      return [{ id: "pm_1", type: "card", brand: "visa", last4: "4242", expMonth: 12, expYear: 2030, isDefault: true }];
    },
    async createPaymentMethodCheckout(input) {
      checkouts.push(input);
      return { checkoutUrl: "https://checkout.stripe.example/cs_setup" };
    },
    async setDefaultPaymentMethod() {},
    async removePaymentMethod() {},
  };
}

function provider(client = fakeClient()) {
  const tokens = createRouterTokens(client);
  return { client, tokens, provider: createPymthouseProvider({ router: ROUTER, pymthouse: client, tokens, catalogue: CATALOGUE, pending: createMockProvider() }) };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the PymtHouse provider", () => {
  it("sells the configured packs at their price, within PymtHouse's top-up limits", async () => {
    const { provider: p } = provider();
    expect((await p.plans.listCreditPacks()).map((pack) => [pack.id, pack.credits, pack.price.amount, pack.popular])).toEqual([
      ["pck_usd10", 1000, "10.00", false],
      ["pck_usd25", 2500, "25.00", true],
    ]);
    expect(await p.plans.getTopUpRange()).toEqual({ enabled: true, min: { amount: "1.00", currency: "USD" }, max: { amount: "10000.00", currency: "USD" } });
    expect(p.features).toMatchObject({ workspaces: false, grants: false, credit_packs: true, custom_top_up: true });
  });

  it("buys credit on PymtHouse's checkout, for the person by their id at this app", async () => {
    const { provider: p, client } = provider();
    const outcome = await p.budgets.purchase({ accountId: "sub-123", price: { amount: "25.00", currency: "USD" }, credit: { amount: "25.00", currency: "USD" }, returnTo: RETURN, operationRef: "ref-1" });
    expect(outcome).toEqual({ status: "redirect", url: "https://checkout.stripe.example/cs_test" });
    expect(client.checkouts).toEqual([{ externalUserId: "sub-123", amountUsd: "25.00", successUrl: RETURN.success, cancelUrl: RETURN.cancel }]);
  });

  it("refuses to sell more credit than is paid for", async () => {
    const { provider: p } = provider();
    await expect(p.budgets.purchase({ accountId: "sub-123", price: { amount: "10.00", currency: "USD" }, credit: { amount: "11.00", currency: "USD" }, returnTo: RETURN, operationRef: "ref-2" })).rejects.toThrow(/credits what is paid/);
  });

  it("reads a person's allocation from the router with their own router token", async () => {
    const fetch = vi.fn(async () => Response.json({ allocation_id: "alc_1", status: "active", granted: { amount: "25", currency: "USD" }, spent: { amount: "1.5", currency: "USD" }, available: { amount: "23.5", currency: "USD" } }));
    vi.stubGlobal("fetch", fetch);
    const { provider: p } = provider();
    expect(await p.budgets.getAllocation("sub-123")).toMatchObject({ id: "alc_1", user_id: "sub-123", available: { amount: "23.5" } });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(url)).toBe("https://router.example/v1/allowance");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer rt_sub-123_1");
  });

  it("leaves grants and operator top-ups to PymtHouse", async () => {
    const { provider: p } = provider();
    expect(await p.budgets.listGrants()).toEqual([]);
    await expect(p.budgets.topUpAllocation("sub-123", { amount: "5.00", currency: "USD" }, "ref-3")).rejects.toThrow(/PymtHouse/);
  });

  it("answers a purchase through the API client with the payment page", async () => {
    const { provider: p } = provider();
    const api = createApiClient({ env: { MOCK_ONLY: "1" }, provider: p, user: { id: "sub-123", name: "Ada" } });
    expect((await api.buyCreditPack("pck_usd25", "ref-4", RETURN)).data).toEqual({ status: "redirect", url: "https://checkout.stripe.example/cs_test" });
  });
});

describe("a person's usage and cards at PymtHouse", () => {
  it("reads their jobs and what each cost from the router, with their own token, in credits at the balance's rate", async () => {
    const answers: Record<string, unknown> = {
      "/v1/jobs": [
        { id: "j1", app: "anlivepeer/chat/gemma4-26b", state: "succeeded", created_at: "2026-12-03T04:00:00Z" },
        { id: "j2", app: "image-edit", state: "failed", created_at: "2026-12-03T03:00:00Z" },
        { id: "j3", app: "image-edit", state: "running", created_at: "2026-12-03T02:00:00Z" },
      ],
      "/v1/costs/projections": [
        { job_id: "j1", status: "observed", fees: { fee_usd: "0.0123" }, billable: { fee_usd: "0.0123" } },
        { job_id: "j2", status: "observed", fees: { fee_usd: "0.05" }, billable: { fee_usd: "0" } },
      ],
      "/v1/costs/summary": {
        start: "2026-11-03T00:00:00Z",
        end: "2026-12-03T00:00:00Z",
        by_class: { delivered: { fee_usd: "0.0123", row_count: 1 }, failed_after_payment: { fee_usd: "0.05", row_count: 1 }, pending: { fee_usd: "9", row_count: 1 } },
        jobs_with_cost: 2,
        jobs_pending: 1,
        by_app: { "image-edit": { failed_after_payment: { fee_usd: "0.05", row_count: 1 } }, "anlivepeer/chat/gemma4-26b": { delivered: { fee_usd: "0.0123", row_count: 1 } } },
      },
    };
    const fetch = vi.fn(async (url: URL | string) => Response.json(answers[new URL(String(url)).pathname]));
    vi.stubGlobal("fetch", fetch);
    const { provider: p } = provider();
    const entries = await p.usage.listUsage({ userId: "sub-123", limit: 3 });
    expect(entries.map((entry) => [entry.id, entry.app, entry.credits, entry.status])).toEqual([
      ["j1", "anlivepeer/chat/gemma4-26b", 2, "delivered"],
      ["j2", "image-edit", 5, "failed_after_payment"],
      ["j3", "image-edit", 0, "pending"],
    ]);
    // A pending fee can still grow, so it isn't counted as spent.
    expect(await p.usage.getUsageSummary({ userId: "sub-123" })).toEqual({
      credits: 7,
      wholesale: { amount: "0.062300", currency: "USD" },
      jobs: 2,
      by_app: [
        { app: "image-edit", credits: 5, jobs: 1 },
        { app: "anlivepeer/chat/gemma4-26b", credits: 2, jobs: 1 },
      ],
    });
    for (const [, init] of fetch.mock.calls as unknown as Array<[string, RequestInit]>) {
      expect(new Headers(init.headers).get("authorization")).toBe("Bearer rt_sub-123_1");
    }
  });

  it("lists, adds on PymtHouse's page, and changes the person's cards", async () => {
    const { provider: p, client } = provider();
    expect(p.features.payment_methods).toBe(true);
    expect(await p.paymentMethods.list("sub-123")).toEqual([{ id: "pm_1", brand: "visa", last4: "4242", exp_month: 12, exp_year: 2030, is_default: true }]);
    expect(await p.paymentMethods.add("sub-123", RETURN)).toEqual({ url: "https://checkout.stripe.example/cs_setup" });
    expect(client.checkouts).toEqual([{ externalUserId: "sub-123", successUrl: RETURN.success, cancelUrl: RETURN.cancel }]);
  });

  it("shows no sample plans: PymtHouse keeps none for an M4 app yet", async () => {
    const { provider: p } = provider();
    expect(p.features).toMatchObject({ plans: false, allowances: false, users: false });
  });
});

describe("registering a person with PymtHouse", () => {
  const client = () => createPymthouseClient({ url: "https://pymthouse.example", clientId: "app_1", m2mClientId: "m2m_1", m2mClientSecret: "s3cret", routerAudience: "https://router.example" });

  it("names only their id, with the app's M2M client", async () => {
    const fetch = vi.fn(async () => Response.json({ externalUserId: "sub-123", status: "active" }, { status: 201 }));
    vi.stubGlobal("fetch", fetch);
    await client().registerPerson("sub-123");
    const [url, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(init.method).toBe("POST");
    expect(String(url)).toBe("https://pymthouse.example/api/v1/apps/app_1/users");
    expect(new Headers(init.headers).get("authorization")).toBe(`Basic ${Buffer.from("m2m_1:s3cret").toString("base64")}`);
    // A status would reactivate someone the app's owner deactivated at PymtHouse.
    expect(JSON.parse(String(init.body))).toEqual({ externalUserId: "sub-123" });
  });

  it("carries PymtHouse's refusal without the credential", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "Unauthorized" }, { status: 401 })));
    const refused = await client().registerPerson("sub-123").catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(PymthouseError);
    expect(refused).toMatchObject({ status: 401 });
    expect(String((refused as Error).message)).toBe("PymtHouse refused to register a person: Unauthorized");
  });

  it("says why when PymtHouse answers with problem details, as it does at the app's user limit", async () => {
    const problem = { type: "https://pymthouse.example/problems/app-not-activated", title: "App cannot provision end users", status: 403, code: "end_user_cap_reached", detail: "App end-user cap reached" };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(problem, { status: 403 })));
    const refused = await client().registerPerson("sub-123").catch((error: unknown) => error);
    expect(refused).toMatchObject({ status: 403, code: "end_user_cap_reached", message: "PymtHouse refused to register a person: App end-user cap reached" });
  });
});

describe("router tokens", () => {
  it("are minted once per person and kept until a minute before they expire", async () => {
    let now = 1_000_000;
    const minted: string[] = [];
    const tokens = createRouterTokens({
      async mintRouterToken(externalUserId) {
        minted.push(externalUserId);
        return { token: `rt_${minted.length}`, expiresAt: now + 900_000 };
      },
    }, () => now);
    expect(await Promise.all([tokens.tokenFor("a"), tokens.tokenFor("a")])).toEqual(["rt_1", "rt_1"]);
    now += 830_000;
    expect(await tokens.tokenFor("a")).toBe("rt_1");
    now += 20_000;
    expect(await tokens.tokenFor("a")).toBe("rt_2");
    tokens.forget("a");
    expect(await tokens.tokenFor("a")).toBe("rt_3");
    expect(minted).toEqual(["a", "a", "a"]);
  });

  it("are asked for with the app's M2M client, the router's audience and the person's id", async () => {
    const fetch = vi.fn(async () => Response.json({ access_token: "rt", token_type: "Bearer", expires_in: 900 }));
    vi.stubGlobal("fetch", fetch);
    const client = createPymthouseClient({ url: "https://pymthouse.example", clientId: "app_1", m2mClientId: "m2m_1", m2mClientSecret: "s3cret", routerAudience: "https://router.example" });
    expect((await client.mintRouterToken("sub-123")).token).toBe("rt");
    const [url, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe("https://pymthouse.example/api/v1/oidc/token");
    expect(Object.fromEntries(new URLSearchParams(String(init.body)))).toEqual({ grant_type: "client_credentials", resource: "https://router.example", external_user_id: "sub-123" });
    expect(new Headers(init.headers).get("authorization")).toBe(`Basic ${Buffer.from("m2m_1:s3cret").toString("base64")}`);
  });

  it("carry PymtHouse's refusal without the credential", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "temporarily_unavailable", error_description: "The router cannot allot right now" }, { status: 503 })));
    const client = createPymthouseClient({ url: "https://pymthouse.example", clientId: "app_1", m2mClientId: "m2m_1", m2mClientSecret: "s3cret", routerAudience: "https://router.example" });
    const refused = await client.mintRouterToken("sub-123").catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(PymthouseError);
    expect(refused).toMatchObject({ status: 503, code: "temporarily_unavailable" });
    expect(String((refused as Error).message)).not.toContain("s3cret");
  });
});
