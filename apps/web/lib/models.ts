import "server-only";

import { appModel, knownProfile, recent, sessionAppProfile, type AppModel, type AppProfile, type DataSource, type Offering, type Sourced } from "@livepeer/api-client";
import { placeCapability } from "@livepeer/config";

import { instance } from "./instance";
import { buildOperatorClient } from "./operator/client";

const TTL_MS = 5 * 60_000;
interface Described {
  model: AppModel | null;
  profile: AppProfile | null;
  source: DataSource;
}

/** How long a description is still shown while a newer one is read. */
export const KEPT_MS = 60 * 60_000;

/** One for the whole process, so what is read as the server starts is there for every page. */
const held = globalThis as typeof globalThis & { livepeerDescribed?: ReturnType<typeof recent<Described>> };

/** Read again after a few minutes, since runners change slowly. Until an hour has passed nobody waits for that, unless a job is made from it. */
const recently = (held.livepeerDescribed ??= recent<Described>({ freshMs: TTL_MS, keptMs: KEPT_MS }));

/** A session app's runners say nothing about themselves, so its model is named as this instance asks for it. */
function sessionModel(app: string): AppModel | null {
  const known = sessionAppProfile(app);
  return known ? { app, model: known.model, context_tokens: null } : null;
}

const UNREAD: Described = { model: null, profile: null, source: "live" };

/** What one app's runners say about themselves, read with the reader token. */
function described(app: string, current: boolean): Promise<Described> {
  return recently(app, async () => {
    const { data, source } = await (await buildOperatorClient()).listRunners(app);
    return { model: appModel(app, data) ?? sessionModel(app), profile: knownProfile(app, data), source };
  }, current).catch(() => UNREAD);
}

/** How an app's runners are spoken to, for making something with it. Null when this instance doesn't know how. A page that only lists apps passes `current` as false, and isn't kept waiting for a newer answer. */
export async function describeProfile(app: string, current = true): Promise<AppProfile | null> {
  return (await described(app, current)).profile;
}

/**
 * The models behind the given apps, from their runners' descriptions. Discovery doesn't say which
 * model serves an app (engine request R1), so this reads them with the reader token: the one
 * user-facing read made with it. It stays on the server, and only model names and context sizes
 * leave it. A failed read names nothing. `current` is for making a job from it.
 */
export async function describeApps(apps: ReadonlyArray<string>, current = false): Promise<Sourced<AppModel[]>> {
  const found = await Promise.all([...new Set(apps)].map((app) => described(app, current)));
  return {
    data: found.flatMap((entry) => entry.model ?? []),
    source: found.some((entry) => entry.source === "live") ? "live" : "mock",
  };
}

/** The models behind the apps on offer, for the studio picker and the agent's steps. Media tools run no model. */
export async function appModels(offerings: ReadonlyArray<Offering>, current = false): Promise<Sourced<AppModel[]>> {
  const { capabilities } = await instance();
  return describeApps(offerings.filter((offering) => placeCapability(offering, capabilities?.overrides).kind !== "media-action").map((offering) => offering.app), current);
}
