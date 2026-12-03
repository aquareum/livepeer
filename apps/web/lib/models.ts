import "server-only";

import { appModel, knownProfile, sessionAppProfile, type AppModel, type AppProfile, type DataSource, type Offering, type Sourced } from "@livepeer/api-client";
import { placeCapability } from "@livepeer/config";

import { instance } from "./instance";
import { buildOperatorClient } from "./operator/client";

const TTL_MS = 5 * 60_000;
interface Described {
  at: number;
  model: AppModel | null;
  profile: AppProfile | null;
  source: DataSource;
}

const cache = new Map<string, Described>();

/** A session app's runners say nothing about themselves, so its model is named as this instance asks for it. */
function sessionModel(app: string): AppModel | null {
  const known = sessionAppProfile(app);
  return known ? { app, model: known.model, context_tokens: null } : null;
}

/** What one app's runners say about themselves, read with the reader token. */
async function described(app: string): Promise<Described> {
  const cached = cache.get(app);
  if (cached && Date.now() - cached.at < TTL_MS) return cached;
  const client = await buildOperatorClient();
  const entry = await client
    .listRunners(app)
    .then((result) => ({ at: Date.now(), model: appModel(app, result.data) ?? sessionModel(app), profile: knownProfile(app, result.data), source: result.source }))
    .catch(() => ({ at: Date.now(), model: null, profile: null, source: "live" as const }));
  cache.set(app, entry);
  return entry;
}

/** How an app's runners are spoken to, for making something with it. Null when this instance doesn't know how. */
export async function describeProfile(app: string): Promise<AppProfile | null> {
  return (await described(app)).profile;
}

/**
 * The models behind the given apps, from their runners' descriptions. Discovery doesn't say which
 * model serves an app (engine request R1), so this reads them with the reader token: the one
 * user-facing read made with it. It stays on the server, and only model names and context sizes
 * leave it. Cached for a few minutes, since runners change slowly; a failed read names nothing.
 */
export async function describeApps(apps: ReadonlyArray<string>): Promise<Sourced<AppModel[]>> {
  const found = await Promise.all([...new Set(apps)].map(described));
  return {
    data: found.flatMap((entry) => entry.model ?? []),
    source: found.some((entry) => entry.source === "live") ? "live" : "mock",
  };
}

/** The models behind the apps on offer, for the studio picker and the agent's steps. Media tools run no model. */
export async function appModels(offerings: ReadonlyArray<Offering>): Promise<Sourced<AppModel[]>> {
  const { capabilities } = await instance();
  return describeApps(offerings.filter((offering) => placeCapability(offering, capabilities?.overrides).kind !== "media-action").map((offering) => offering.app));
}
