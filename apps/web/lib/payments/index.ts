import "server-only";

import { createBatteriesProvider, createPymthouseProvider, mockProvider, type PaymentProvider } from "@livepeer/api-client";

import { mockMode } from "../auth/secret";
import { env } from "../env";
import { instance } from "../instance";
import { pymthouse } from "./pymthouse";

const DEFAULT_PACKS = [{ priceUsd: 10 }, { priceUsd: 25, popular: true }, { priceUsd: 50 }];

/**
 * The payment provider this instance is configured for. `readOnly` leaves the admin tokens out of it. Mock-only
 * mode, or a provider whose engine isn't set, gives the process's shared mock.
 */
export async function paymentProvider(readOnly = false): Promise<PaymentProvider> {
  const config = await instance();
  const url = config.engine?.url ?? env("ENGINE_URL");
  const chosen = config.payments?.provider;
  if (!url || mockMode() || (chosen !== "batteries" && chosen !== "pymthouse")) return mockProvider();

  if (chosen === "batteries") {
    const reader = env("ENGINE_READER_TOKEN");
    const admin = readOnly ? undefined : env("ENGINE_ADMIN_TOKEN");
    // The only token that can enlarge the grant. Optional: without it the grant is topped up on the host.
    const clearinghouse = readOnly ? undefined : env("ENGINE_CLEARINGHOUSE_TOKEN");
    return createBatteriesProvider({ url, ...(reader ? { reader } : {}), ...(admin ? { admin } : {}), ...(clearinghouse ? { clearinghouse } : {}) });
  }

  const sells = (await pymthouse())!;
  const catalogue = config.payments?.pymthouse;
  return createPymthouseProvider({
    // The engine is the router: the work engine serving the app owner's tenant at PymtHouse.
    router: { url },
    pymthouse: sells.client,
    tokens: sells.tokens,
    catalogue: { packs: catalogue?.packs ?? DEFAULT_PACKS, topUp: catalogue?.topUp ?? null, creditsPerUsd: config.pricing?.creditsPerUsd ?? 100 },
    // Users, plans, usage and workspaces stay on the shared mock, in PymtHouse's shape, as everywhere else.
    pending: mockProvider(),
  });
}

/**
 * The provider the user app buys and reads credit through. PymtHouse sells credit, so a PymtHouse instance's user
 * app uses it. Batteries sells nothing and has no users, usage or workspaces, so a Batteries instance's user app
 * keeps the shared mock for those, as it always has; its balance is read live from the engine either way.
 */
export async function userAppProvider(): Promise<PaymentProvider> {
  const provider = await paymentProvider();
  return provider.id === "pymthouse" ? provider : mockProvider();
}
