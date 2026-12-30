/** What an amount of ETH costs when someone sells it, in US dollars. */
export interface EthQuote {
  /** What the ETH is worth at the market's price. */
  usd: number;
  /** All that the seller takes for it: its fee, and how far its price is above the market's. */
  adds_usd: number;
  /** What the buyer pays. */
  total_usd: number;
}

/** How a seller reaches someone, to know that it is them who pays. */
export type BuyerContact = "email" | "phone";

/** Which checks a buyer has passed, by the names the seller gave them. */
export interface BuyerChecks {
  email: string;
  phone: string;
}

/**
 * Whoever sells an owner the ETH for their wallet, paid with Apple Pay or Google Pay (docs/buying-eth.md). The ETH goes from
 * them to the wallet. That it came is read from the wallet, and never taken from the seller.
 */
export interface EthSeller {
  quote(usd: number): Promise<EthQuote>;
  /** Sends a code, and answers with the name of the check it is for. */
  sendCode(contact: BuyerContact, to: string): Promise<string>;
  /** False when that isn't the code that was sent. */
  checkCode(check: string, code: string): Promise<boolean>;
  /** Buys ETH worth `usd` for one address. Null on sample data, which has no wallet. */
  buy(purchase: { usd: number; address: string | null; checks: BuyerChecks }): Promise<void>;
}

/** The least and the most ETH that can be bought at once, in US dollars. Someone new to Coinbase may spend $500 a week. */
export const LEAST_BUY_USD = 5;
export const MOST_BUY_USD = 450;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** An email address, or a US phone number as +1 and ten digits. Null when what was typed is neither. */
export function buyerContact(contact: BuyerContact, typed: string): string | null {
  if (contact === "email") return EMAIL.test(typed.trim()) && typed.length <= 254 ? typed.trim() : null;
  const digits = typed.replace(/[\s().-]/g, "").replace(/^\+?1(?=\d{10}$)/, "");
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(digits) ? `+1${digits}` : null;
}

/** What Coinbase took on 30 December 2026: 2.5% on top, and a price 3.1% above the market's. */
const SAMPLE_FEE = 0.025;
const SAMPLE_MARKUP = 0.031;
/** The one code that is wrong on sample data, so that can be tried too. */
const WRONG_CODE = "000000";
const cents = (usd: number) => Math.round(usd * 100) / 100;
const soon = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A seller for sample data. It sends no codes, charges nobody and sells nothing. */
export const mockEthSeller: EthSeller = {
  async quote(usd) {
    await soon(250);
    const total_usd = cents(usd * (1 + SAMPLE_MARKUP) * (1 + SAMPLE_FEE));
    return { usd, adds_usd: cents(total_usd - usd), total_usd };
  },
  async sendCode(contact) {
    await soon(500);
    return `sample-${contact}`;
  },
  async checkCode(_check, code) {
    await soon(500);
    return code !== WRONG_CODE;
  },
  async buy() {
    await soon(900);
  },
};
