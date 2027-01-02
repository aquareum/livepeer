/** Fewer, and the cheapest jobs would round up to much more than they cost. */
export const LEAST_CREDIT_RATE = 100;
export const MOST_CREDIT_RATE = 10_000;
const whole = new Intl.NumberFormat("en-US");

/** What is wrong with a number of credits to the dollar, or null. */
export const creditRateProblem = (rate: number): string | null =>
  Number.isInteger(rate) && rate >= LEAST_CREDIT_RATE && rate <= MOST_CREDIT_RATE ? null : `Choose a whole number from ${whole.format(LEAST_CREDIT_RATE)} to ${whole.format(MOST_CREDIT_RATE)}.`;
