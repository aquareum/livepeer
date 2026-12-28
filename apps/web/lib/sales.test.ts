import type { Grant, PayingWallet, PaymentProvider } from "@livepeer/api-client";
import { preset, type InstanceConfig } from "@livepeer/config";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ wallet: null as Partial<PayingWallet> | null, grants: [] as unknown[] }));
vi.mock("./operator/clearinghouse", () => ({ payingWallet: async () => state.wallet }));
vi.mock("./operator/client", () => ({ paymentProvider: async () => ({ budgets: { listGrants: async () => state.grants } }) }));

import { pricingFor } from "./pricing";
import { cardSales } from "./sales";

const selling: InstanceConfig = { ...preset("full"), payments: { mode: "merchant" }, pricing: { creditsPerUsd: 100, markup: { default: 1.5, perApp: { "livepeer/a": 3 } } } };
const owned: InstanceConfig = { ...selling, payments: { mode: "owner" } };
const usd = (amount: string) => ({ amount, currency: "USD" });
const grant = { funded: usd("100"), allocated: usd("60"), spent: usd("20") } as Grant;

describe("selling credits", () => {
  const ask = vi.fn<typeof fetch>();
  beforeEach(() => {
    vi.stubEnv("MOCK_ONLY", "");
    vi.stubEnv("CUSTOMER_PAYMENTS_URL", "http://cards.test");
    vi.stubEnv("ENGINE_ADMIN_TOKEN", "lpk_admin");
    vi.stubEnv("ENGINE_READER_TOKEN", "lpk_reader");
    vi.stubGlobal("fetch", ask.mockReset().mockImplementation(async () => Response.json({ id: "cs_1", url: "https://checkout.test" })));
    state.wallet = null;
    state.grants = [grant];
  });
  const start = (adds: string) => (cardSales(selling) as PaymentProvider["cards"]).start({ amount: usd("50.00"), returnUrl: "https://acme.test/", requestRef: "press-1", customer: { account_id: "p", adds: usd(adds), label: "credits" } });

  it("keeps one markup back on the network, and changes nothing on sample data or where the owner pays", () => {
    expect(pricingFor(selling)).toMatchObject({ default: 1.5, perApp: {}, keptBack: true });
    expect(pricingFor(owned)).toMatchObject({ default: 1, inDollars: true });
    expect(pricingFor(owned).keptBack).toBeUndefined();
    vi.stubEnv("MOCK_ONLY", "1");
    expect(pricingFor(selling)).toMatchObject({ default: 1.5, perApp: { "livepeer/a": 3 } });
    expect(pricingFor(selling).keptBack).toBeUndefined();
  });

  it("is off where the owner pays, and until there is somewhere to pay and a key to give credit with", () => {
    expect(cardSales(owned)).toBeNull();
    vi.stubEnv("ENGINE_ADMIN_TOKEN", "");
    expect(cardSales(selling)).toBeNull();
    vi.stubEnv("ENGINE_ADMIN_TOKEN", "lpk_admin");
    vi.stubEnv("CUSTOMER_PAYMENTS_URL", "");
    expect(cardSales(selling)).toBeNull();
  });

  it("sends the admin token, and the customer it is for", async () => {
    await start("10");
    const init = ask.mock.calls[0]![1]!;
    expect(init.headers).toMatchObject({ Authorization: "Bearer lpk_admin" });
    expect(JSON.parse(String(init.body)).customer).toEqual({ account_id: "p", adds: usd("10"), label: "credits" });
  });

  it("opens no page for credit the wallet couldn't cover, on top of what customers hold", async () => {
    // $80 may be spent, the wallet has $50 and customers hold $40.
    state.wallet = { usd: 50 };
    await expect(start("10.01")).rejects.toMatchObject({ code: "not_covered" });
    expect(ask).not.toHaveBeenCalled();
    await start("10");
    expect(ask).toHaveBeenCalledOnce();
  });
});
