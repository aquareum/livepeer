import { createHmac } from "node:crypto";

export interface MoonPayKeys {
  /** Names the account in the link. Public. */
  publishable: string;
  /** Signs the link. Never leaves the server. */
  secret: string;
}

export interface MoonPayPurchase {
  address: string;
  usd: number;
  /** The buyer's own IP address, which MoonPay matches the link to. Null when it isn't known. */
  ip: string | null;
  /** Where MoonPay sends the buyer afterwards. It takes only https. */
  returnUrl: string;
}

const hmac = (secret: string, text: string) => createHmac("sha256", secret).update(text).digest("base64");

/** Whether the keys are MoonPay's test keys, with which no card is charged and no real ETH is sent. */
export const inTestMode = ({ publishable }: Pick<MoonPayKeys, "publishable">): boolean => publishable.startsWith("pk_test_");

/**
 * MoonPay's page for one purchase: ETH on Arbitrum One, sent to this address and no other. The signature covers everything
 * in the link, so nobody can change the address in it. https://dev.moonpay.com/widget/on-ramp/customization/url-signing
 */
export function moonPayLink({ address, usd, ip, returnUrl }: MoonPayPurchase, keys: MoonPayKeys): string {
  const url = new URL(inTestMode(keys) ? "https://buy-sandbox.moonpay.com/" : "https://buy.moonpay.com/");
  url.searchParams.set("apiKey", keys.publishable);
  url.searchParams.set("currencyCode", "eth_arbitrum");
  url.searchParams.set("walletAddress", address);
  url.searchParams.set("showWalletAddressForm", "true");
  url.searchParams.set("baseCurrencyCode", "usd");
  url.searchParams.set("baseCurrencyAmount", String(usd));
  if (returnUrl.startsWith("https://")) url.searchParams.set("redirectURL", returnUrl);
  if (ip) url.searchParams.set("allowedIpAddress", hmac(keys.secret, ip));
  // Last, and over the query just as it is sent.
  return `${url.href}&signature=${encodeURIComponent(hmac(keys.secret, url.search))}`;
}
