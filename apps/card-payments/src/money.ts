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

/** Millionths as the decimal the clearinghouse takes: "50.000000". */
export const decimalOfMicros = (micros: bigint): string => `${micros / 1_000_000n}.${String(micros % 1_000_000n).padStart(6, "0")}`;
