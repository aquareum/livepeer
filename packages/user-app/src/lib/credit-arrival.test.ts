import type { CreditBalance } from "@livepeer/api-client";
import { describe, expect, it, vi } from "vitest";

import { ARRIVAL_LOOKS, afterPurchase, watchForCredit } from "./credit-arrival";

const balance = (credits: number): CreditBalance => ({ credits, allowance: { granted: "0", spent: "0", available: String(credits / 100), currency: "USD" } });
const instant = async () => {};

describe("after a purchase", () => {
  it("goes to the payment page when the provider takes payment there", () => {
    expect(afterPurchase({ status: "redirect", url: "https://checkout.stripe.test/c/cs_1" })).toEqual({ leave: "https://checkout.stripe.test/c/cs_1" });
  });

  it("shows the new balance when the credit landed at once", () => {
    expect(afterPurchase({ status: "completed", balance: balance(5000) })).toEqual({ balance: balance(5000) });
  });
});

describe("waiting for credit paid for elsewhere", () => {
  it("stops looking once the balance rises", async () => {
    const refresh = vi.fn().mockResolvedValueOnce(balance(100)).mockResolvedValueOnce(balance(2600));
    const seen = vi.fn();
    expect(await watchForCredit({ baseline: 100, current: 100, refresh, seen, signal: new AbortController().signal, wait: instant })).toBe("arrived");
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(seen).toHaveBeenLastCalledWith(balance(2600));
  });

  it("looks a bounded number of times, then says the credit is late", async () => {
    const refresh = vi.fn().mockResolvedValue(balance(100));
    expect(await watchForCredit({ baseline: 100, current: 100, refresh, seen: () => {}, signal: new AbortController().signal, wait: instant })).toBe("late");
    expect(refresh).toHaveBeenCalledTimes(ARRIVAL_LOOKS);
  });

  it("counts a failed read as a look and keeps going", async () => {
    const refresh = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(balance(900));
    expect(await watchForCredit({ baseline: 100, current: 100, refresh, seen: () => {}, signal: new AbortController().signal, wait: instant })).toBe("arrived");
  });

  it("reads nothing when the credit landed before the person came back", async () => {
    const refresh = vi.fn();
    expect(await watchForCredit({ baseline: 100, current: 2600, refresh, seen: () => {}, signal: new AbortController().signal, wait: instant })).toBe("arrived");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("stops when the page goes away", async () => {
    const controller = new AbortController();
    const refresh = vi.fn().mockResolvedValue(balance(100));
    controller.abort();
    expect(await watchForCredit({ baseline: 100, current: 100, refresh, seen: () => {}, signal: controller.signal, wait: instant })).toBe("stopped");
    expect(refresh).not.toHaveBeenCalled();
  });
});
