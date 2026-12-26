import type { InstanceConfig } from "./generated";

/** What one shared key may do: requests in a minute, generations waiting or being made at once, and failures given back in a day. */
export interface SharedKeyLimits {
  requestsPerMinute: number;
  atOnce: number;
  giveBacksPerDay: number;
}

/** A shared key serves an app's many users, so it gets far more than one person's key does. */
export function sharedKeyLimits(config: Pick<InstanceConfig, "api">): SharedKeyLimits {
  const { requestsPerMinute = 3000, atOnce = 100, giveBacksPerDay = 1000 } = config.api?.sharedKeys ?? {};
  return { requestsPerMinute, atOnce, giveBacksPerDay };
}
