/** Stripe counts US dollars in cents and the clearinghouse takes decimals. Between them an amount is whole millionths of a dollar, never a float. */
const MICROS_PER_CENT = 10_000n;

export const microsOfCents = (cents: number): bigint => {
  if (!Number.isSafeInteger(cents) || cents <= 0) throw new RangeError("An amount is a whole number of cents, and more than none");
  return BigInt(cents) * MICROS_PER_CENT;
};

/** "50.00", or null for anything that isn't dollars and cents. */
export function centsOfDecimal(amount: unknown): number | null {
  if (typeof amount !== "string") return null;
  const match = /^(0|[1-9]\d{0,8})(?:\.(\d{1,2}))?$/.exec(amount);
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

export const decimalOfCents = (cents: number): string => `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;

/** Millionths from a decimal with up to six places, or null for anything else, or none. */
export function microsOfDecimal(amount: unknown): bigint | null {
  const match = typeof amount === "string" ? /^(0|[1-9]\d{0,8})(?:\.(\d{1,6}))?$/.exec(amount) : null;
  if (!match) return null;
  const micros = BigInt(match[1]!) * 1_000_000n + BigInt((match[2] ?? "").padEnd(6, "0"));
  return micros > 0n ? micros : null;
}

/** What is left of a balance, in whole millionths. One that was overdrawn has nothing left. Null for what isn't an amount. */
export function microsLeft(amount: unknown): bigint | null {
  if (typeof amount !== "string" || !/^-?\d{1,12}(?:\.\d+)?$/.test(amount)) return null;
  return amount.startsWith("-") ? 0n : (microsOfDecimal(amount.replace(/(\.\d{6})\d+$/, "$1")) ?? 0n);
}

/** Millionths as the decimal the clearinghouse takes: "50.000000". */
export const decimalOfMicros = (micros: bigint): string => `${micros / 1_000_000n}.${String(micros % 1_000_000n).padStart(6, "0")}`;
