import type { Customer, Customers, PaymentProvider } from "@livepeer/api-client";
import { adminOpenToAll, modeOf, type InstanceConfig } from "@livepeer/config";

/**
 * Whether this instance can tell what it sold. A merchant whose customers sign in can. One with a product of
 * its own can only where the payment provider keeps customers for it: with neither, every job known here is the
 * merchant's own, and calling it revenue would be making a figure up.
 */
export const knowsSales = (config: Pick<InstanceConfig, "payments" | "surfaces" | "auth">, provider: Pick<PaymentProvider, "features">): boolean =>
  modeOf(config) === "merchant" && (!adminOpenToAll(config) || provider.features.customers);

/** Who the customers are: everyone but the team where customers sign in, and otherwise those a backend made. */
export const customersOf = (signInHere: boolean, team: ReadonlyArray<string>, made: ReadonlyArray<Pick<Customer, "id">>): Customers => (signInHere ? { except: team } : { only: made.map(({ id }) => id) });
