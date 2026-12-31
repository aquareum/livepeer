export const dollars = (value: number): string => new Intl.NumberFormat("en", { style: "currency", currency: "USD" }).format(value);

/** An amount of dollars as it is typed. Null until it is one. */
export function dollarsOf(typed: string): number | null {
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(typed.trim())) return null;
  const amount = Number(typed);
  return amount > 0 ? amount : null;
}
