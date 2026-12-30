import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { asOwner, payPretend } = vi.hoisted(() => ({ asOwner: vi.fn(), payPretend: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../origin", () => ({ origin: async () => "https://seller.example" }));
vi.mock("../operator/client", () => ({ requireOperator: asOwner }));
vi.mock("../operator/clearinghouse", () => ({ payPretend }));

import { POST } from "../../app/buy-eth/pay/route";
import { buyEthUrl, canBuyEth, ethSeller, purchaseOf } from ".";
import { moonPayLink } from "./moonpay";

const ADDRESS = `0x${"ab".repeat(20)}`;
const KEYS = { publishable: "pk_test_key", secret: "sk_test_key" };
const hmac = (text: string) => createHmac("sha256", KEYS.secret).update(text).digest("base64");

const press = (fields: Record<string, string>, ip = "203.0.113.9") => POST(new Request("https://seller.example/buy-eth/pay", { method: "POST", body: new URLSearchParams(fields), headers: { "x-forwarded-for": `10.9.9.9, ${ip}` } }));
const sells = () => {
  vi.stubEnv("MOONPAY_PUBLISHABLE_KEY", KEYS.publishable);
  vi.stubEnv("MOONPAY_SECRET_KEY", KEYS.secret);
};

beforeEach(() => {
  for (const name of ["MOCK_ONLY", "ETH_CARD_URL", "MOONPAY_PUBLISHABLE_KEY", "MOONPAY_SECRET_KEY"]) vi.stubEnv(name, "");
  asOwner.mockReset().mockResolvedValue({ role: "owner" });
  payPretend.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("a link to MoonPay", () => {
  it("is for ETH on Arbitrum, to one address, opened from one IP address, and signed over all of it", () => {
    const link = moonPayLink({ address: ADDRESS, usd: 131, ip: "203.0.113.9", returnUrl: "https://seller.example/buy-eth/done" }, KEYS);
    const url = new URL(link);
    expect(url.origin).toBe("https://buy-sandbox.moonpay.com");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ apiKey: "pk_test_key", currencyCode: "eth_arbitrum", walletAddress: ADDRESS, baseCurrencyAmount: "131", redirectURL: "https://seller.example/buy-eth/done", allowedIpAddress: hmac("203.0.113.9") });
    const [signed, signature] = url.search.split("&signature=");
    expect(decodeURIComponent(signature!)).toBe(hmac(signed!));
    expect(link).not.toContain(KEYS.secret);
  });

  it("goes to the real page with real keys, and leaves out what MoonPay doesn't take", () => {
    const url = new URL(moonPayLink({ address: ADDRESS, usd: 20, ip: null, returnUrl: "http://localhost:3100/buy-eth/done" }, { ...KEYS, publishable: "pk_live_key" }));
    expect(url.origin).toBe("https://buy.moonpay.com");
    expect(url.searchParams.has("redirectURL")).toBe(false);
    expect(url.searchParams.has("allowedIpAddress")).toBe(false);
  });
});

describe("where ETH can be bought", () => {
  it("is nowhere until there is a page, and only one over https", () => {
    expect(canBuyEth()).toBe(false);
    expect(buyEthUrl(50, ADDRESS)).toBeNull();
    for (const url of ["http://seller.example/buy-eth", "javascript:alert(1)", "seller"]) {
      vi.stubEnv("ETH_CARD_URL", url);
      expect(canBuyEth()).toBe(false);
    }
    vi.stubEnv("ETH_CARD_URL", "https://seller.example/buy-eth");
    expect(buyEthUrl(130.2, ADDRESS)).toBe(`https://seller.example/buy-eth?usd=131&address=${ADDRESS}`);
    // The least that is sold, when less than that is still to be sent.
    expect(buyEthUrl(3, ADDRESS)).toContain("usd=20&");
    expect(buyEthUrl(null, ADDRESS)).toBeNull();
  });

  it("is this instance's own page once it has both keys, and on sample data, where nothing is ever sold", () => {
    vi.stubEnv("MOONPAY_PUBLISHABLE_KEY", KEYS.publishable);
    expect(ethSeller()).toBeNull();
    sells();
    expect(ethSeller()?.kind).toBe("moonpay");
    expect(buyEthUrl(50, ADDRESS)).toBe(`/buy-eth?usd=50&address=${ADDRESS}`);
    vi.stubEnv("MOCK_ONLY", "1");
    expect(ethSeller()).toEqual({ kind: "pretend" });
  });

  it("refuses an amount or an address that isn't one", () => {
    const asked = (usd: string, address?: string) => purchaseOf(new URLSearchParams({ usd, ...(address ? { address } : {}) }), { kind: "moonpay", keys: KEYS });
    expect(asked("50", ADDRESS)).toEqual({ usd: 50, address: ADDRESS });
    for (const usd of ["", "19", "50.5", "-50", "1e3", "999999"]) expect(asked(usd, ADDRESS)).toBeNull();
    for (const address of [undefined, "0x12", `${ADDRESS}00`, "someone.eth"]) expect(asked("50", address)).toBeNull();
  });
});

describe("pressing the button", () => {
  it("isn't there where nothing is sold", async () => {
    expect((await press({ usd: "50", address: ADDRESS })).status).toBe(404);
  });

  it("goes to MoonPay with a link for whoever pressed it", async () => {
    sells();
    const answer = await press({ usd: "50", address: ADDRESS });
    expect(answer.status).toBe(303);
    const to = new URL(answer.headers.get("location")!);
    expect(to.searchParams.get("allowedIpAddress")).toBe(hmac("203.0.113.9"));
    expect(to.searchParams.get("walletAddress")).toBe(ADDRESS);
    expect((await press({ usd: "5", address: ADDRESS })).headers.get("location")).toBe("/buy-eth");
    expect(payPretend).not.toHaveBeenCalled();
  });

  it("fills only the sample wallet on sample data, and only for whoever may manage its money", async () => {
    vi.stubEnv("MOCK_ONLY", "1");
    sells();
    expect((await press({ usd: "50" })).headers.get("location")).toBe("/buy-eth/done");
    expect(asOwner).toHaveBeenCalledWith("manage_grants");
    expect(payPretend.mock.calls).toEqual([[50]]);
    await press({ usd: "50", address: ADDRESS });
    asOwner.mockRejectedValue(new Error("Operator role required"));
    await press({ usd: "50" });
    expect(payPretend).toHaveBeenCalledTimes(1);
  });
});
