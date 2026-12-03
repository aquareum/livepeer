import "server-only";

import { createPymthouseClient, createRouterTokens, type PymthouseClient, type PymthouseConfig, type RouterTokens } from "@livepeer/api-client";

import { mockMode } from "../auth/secret";
import { env } from "../env";
import { instance } from "../instance";

/** PymtHouse's address and the app's credentials there, from the environment. Null until all are set. */
export function pymthouseConfig(): PymthouseConfig | null {
  const url = env("PYMTHOUSE_URL");
  const clientId = env("PYMTHOUSE_CLIENT_ID");
  const m2mClientId = env("PYMTHOUSE_M2M_CLIENT_ID");
  const m2mClientSecret = env("PYMTHOUSE_CLIENT_SECRET");
  const routerAudience = env("PYMTHOUSE_ROUTER_AUDIENCE");
  if (!url || !clientId || !m2mClientId || !m2mClientSecret || !routerAudience) return null;
  return { url, clientId, m2mClientId, m2mClientSecret, routerAudience };
}

export interface Pymthouse {
  client: PymthouseClient;
  /** Kept for the process: each person's router token is minted once and reused until it nearly expires. */
  tokens: RouterTokens;
}

let kept: { key: string; value: Pymthouse } | null = null;

/**
 * PymtHouse for an instance that sells through it, or null for any other. Throws when the instance is configured
 * for PymtHouse but its credentials aren't all set, so the mistake is seen instead of everyone working for free.
 */
export async function pymthouse(): Promise<Pymthouse | null> {
  if (mockMode() || (await instance()).payments?.provider !== "pymthouse") return null;
  const config = pymthouseConfig();
  if (!config) throw new Error('payments.provider is "pymthouse" but PYMTHOUSE_URL, PYMTHOUSE_CLIENT_ID, PYMTHOUSE_M2M_CLIENT_ID, PYMTHOUSE_CLIENT_SECRET or PYMTHOUSE_ROUTER_AUDIENCE is not set.');
  // A changed credential (a rotated secret) gets a client and a token cache of its own.
  const key = [config.url, config.clientId, config.m2mClientId, config.m2mClientSecret, config.routerAudience].join("\n");
  if (kept?.key !== key) {
    const client = createPymthouseClient(config);
    kept = { key, value: { client, tokens: createRouterTokens(client) } };
  }
  return kept.value;
}
