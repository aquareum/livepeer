import type { CreditBalance, PurchaseResult } from "@livepeer/api-client";

/** How long the plan page looks for credit paid for on a payment page: twelve looks, five seconds apart. */
export const ARRIVAL_LOOKS = 12;
export const ARRIVAL_INTERVAL_MS = 5_000;

/** What to do with a purchase's answer: go to the payment page, or show the balance it left. */
export function afterPurchase(result: PurchaseResult): { leave: string } | { balance: CreditBalance } {
  return result.status === "redirect" ? { leave: result.url } : { balance: result.balance };
}

/**
 * After a payment, the provider credits the account on its own time. `baseline` is the balance before the person
 * left for the payment page, and `current` the balance the page came back with: when that is above the baseline
 * the credit beat the browser back and nothing is read. Otherwise reads the balance a bounded number of times,
 * handing each to `seen`, until it rises above the baseline. Never polls on: after the last look it says the
 * credit is late, and the page tells the person it will appear once it lands.
 */
export async function watchForCredit(options: {
  baseline: number;
  current: number;
  refresh: () => Promise<CreditBalance>;
  seen: (balance: CreditBalance) => void;
  signal: AbortSignal;
  looks?: number;
  wait?: (ms: number) => Promise<void>;
}): Promise<"arrived" | "late" | "stopped"> {
  const { baseline, refresh, seen, signal, looks = ARRIVAL_LOOKS } = options;
  if (options.current > baseline) return "arrived";
  const wait = options.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (let look = 0; look < looks; look += 1) {
    await wait(ARRIVAL_INTERVAL_MS);
    if (signal.aborted) return "stopped";
    try {
      const balance = await refresh();
      if (signal.aborted) return "stopped";
      seen(balance);
      if (balance.credits > baseline) return "arrived";
    } catch {
      // A failed read is one look spent; the next may answer.
    }
  }
  return "late";
}

const BASELINE_KEY = "livepeer.checkout.baseline";

/** Remembers the balance before leaving for a payment page. Storage may be off; then the return page's balance is the baseline. */
export function rememberBaseline(credits: number): void {
  try {
    window.sessionStorage.setItem(BASELINE_KEY, String(credits));
  } catch {
    // Private mode or storage switched off.
  }
}

/** The balance remembered before the payment page, or `fallback` when there is none. */
export function rememberedBaseline(fallback: number): number {
  try {
    const stored = window.sessionStorage.getItem(BASELINE_KEY);
    const value = stored === null ? Number.NaN : Number(stored);
    return Number.isFinite(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

/** Forgets it once the credit has landed or the page has stopped looking. */
export function forgetBaseline(): void {
  try {
    window.sessionStorage.removeItem(BASELINE_KEY);
  } catch {
    // Storage switched off: there is nothing to forget.
  }
}
