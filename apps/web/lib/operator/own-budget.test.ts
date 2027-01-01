import { createMockProvider } from "@livepeer/api-client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const paid = vi.hoisted(() => ({ provider: null as unknown }));
vi.mock("./client", () => ({ paymentProvider: async () => paid.provider }));

import { OWNER_ID } from "../auth/desktop";
import { giveAllToOwner } from "./own-budget";

const usd = (amount: string) => ({ amount, currency: "USD" as const });
/** An engine's one fund, and what its owner has of it. */
function oneFund(funded: number) {
  const refs = new Set<string>();
  const fund = { funded, allocated: 0 };
  const give = async (amount: { amount: string }) => void (fund.allocated += Number(amount.amount));
  const budgets = {
    listGrants: async () => [{ id: "one", funded: usd(fund.funded.toFixed(2)), allocated: usd(fund.allocated.toFixed(2)) }],
    getAllocation: async () => (fund.allocated > 0 ? { status: "active" } : null),
    provisionAllocation: vi.fn(async ({ amount }: { amount: { amount: string } }) => give(amount)),
    topUpAllocation: vi.fn(async (_id: string, amount: { amount: string }, ref: string) => void (refs.has(ref) || (refs.add(ref), await give(amount)))),
  };
  paid.provider = { ...createMockProvider(), budgets };
  return { fund, budgets };
}

afterEach(() => vi.unstubAllEnvs());

describe("what the owner of a one-person instance may spend", () => {
  it("is all there is, and more as more comes in, given once", async () => {
    vi.stubEnv("DESKTOP_KEY", "window");
    vi.stubEnv("MOCK_ONLY", "");
    const { fund, budgets } = oneFund(0.01);
    await giveAllToOwner();
    expect(budgets.provisionAllocation).not.toHaveBeenCalled();
    fund.funded = 50;
    await giveAllToOwner();
    expect(budgets.provisionAllocation).toHaveBeenCalledWith({ userId: OWNER_ID, grantId: "one", amount: usd("50.00") });
    await giveAllToOwner();
    fund.funded = 70;
    await Promise.all([giveAllToOwner(), giveAllToOwner()]);
    expect(fund.allocated).toBe(70);
  });

  it("is theirs to set anywhere else, and doesn't stop anything when the engine doesn't answer", async () => {
    vi.stubEnv("MOCK_ONLY", "");
    const { budgets } = oneFund(50);
    await giveAllToOwner();
    expect(budgets.provisionAllocation).not.toHaveBeenCalled();
    vi.stubEnv("DESKTOP_KEY", "window");
    budgets.listGrants = () => Promise.reject(new Error("no answer"));
    const said = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(giveAllToOwner()).resolves.toBeUndefined();
    expect(said).toHaveBeenCalledOnce();
    said.mockRestore();
  });
});
