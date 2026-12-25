import type { InstanceDescription } from "@livepeer/api-client/types";

/** The most an agent may spend in a month as someone typed it: in dollars where the instance's owner pays, and in credits where people do. Nothing typed is no limit (null). Undefined when it isn't an amount. */
export function limitFrom(typed: string, { payments_mode, credits_per_usd = 100 }: Pick<InstanceDescription, "payments_mode" | "credits_per_usd">): number | null | undefined {
  const value = typed.trim();
  if (value === "") return null;
  const dollars = payments_mode === "owner";
  if (!(dollars ? /^\d{1,9}(\.\d{1,2})?$/ : /^\d{1,10}$/).test(value)) return undefined;
  const credits = dollars ? Math.round(Number(value) * credits_per_usd) : Number(value);
  return credits >= 1 ? credits : undefined;
}
