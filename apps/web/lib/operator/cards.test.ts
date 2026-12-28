import { CardPaymentsError } from "@livepeer/api-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { cards } = vi.hoisted(() => ({ cards: { limits: vi.fn(), start: vi.fn(), read: vi.fn() } }));
const paymentProvider = vi.hoisted(() => vi.fn(async (_readOnly?: boolean) => ({ cards })));

vi.mock("server-only", () => ({}));
vi.mock("../origin", () => ({ origin: async () => "https://acme.test" }));
vi.mock("./client", () => ({ paymentProvider }));

import { cardLimits, paysByCard, startCardPayment } from "./cards";
import { canAddEth, canTakeBack, knowsWallet, ownClearinghouse, payingWallet } from "./clearinghouse";
import { preset } from "@livepeer/config";

beforeEach(() => {
  for (const ask of Object.values(cards)) ask.mockReset();
  paymentProvider.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("paying the clearinghouse by card", () => {
  it("opens the page to pay on, comes back to Funding, and uses no key that can change anything", async () => {
    cards.start.mockResolvedValue({ id: "cs_1", url: "https://checkout.test/1" });
    expect(await startCardPayment(12.5, "press-0001")).toEqual({ ok: true, url: "https://checkout.test/1" });
    expect(cards.start).toHaveBeenCalledWith({ amount: { amount: "12.50", currency: "USD" }, returnUrl: "https://acme.test/console/funding", requestRef: "press-0001" });
    expect(paymentProvider).toHaveBeenCalledWith(true);
  });

  it("says why it can't in our words, and that nothing was charged", async () => {
    cards.start.mockRejectedValueOnce(new CardPaymentsError(422, "amount_out_of_range"));
    expect(await startCardPayment(5000, "press-0001")).toEqual({ ok: false, error: "Your clearinghouse doesn't take that amount. Choose another." });
    cards.start.mockRejectedValueOnce(new CardPaymentsError(null, null));
    expect(await startCardPayment(50, "press-0001")).toEqual({ ok: false, error: "The payment page didn't open, and nothing was charged. Try again." });
    for (const amount of [0, -5, Number.NaN]) expect((await startCardPayment(amount, "press-0001")).ok).toBe(false);
    expect(cards.start).toHaveBeenCalledTimes(2);
  });

  it("shows Funding without card payments when they don't answer", async () => {
    cards.limits.mockRejectedValue(new CardPaymentsError(null, null));
    expect(await cardLimits()).toBeNull();
  });
});

describe("an instance whose clearinghouse takes cards", () => {
  it("shows no wallet and asks for no ETH, even with a wallet's address set", async () => {
    vi.stubEnv("PAYER_ADDRESS", `0x${"ab".repeat(20)}`);
    vi.stubEnv("WALLET_SETS_ASIDE", "1");
    vi.stubEnv("MOCK_ONLY", "");
    expect([paysByCard(), canAddEth(), knowsWallet()]).toEqual([false, true, true]);
    vi.stubEnv("CARD_PAYMENTS_URL", "http://cards.test");
    expect([paysByCard(), canAddEth(), knowsWallet(), await canTakeBack(), await payingWallet()]).toEqual([true, false, false, false, null]);
    expect(await ownClearinghouse({ ...preset("full"), payments: { mode: "owner" } })).toMatchObject({ open: false, taking_back: null });
  });
});
