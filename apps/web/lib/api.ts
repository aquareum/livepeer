import "server-only";

import { createApiClient, isSharedAccount, mockProvider, type AccountSummary, type Accounts, type ApiClient, type Desk } from "@livepeer/api-client";
import { after } from "next/server";
import { cache } from "react";
import { isCapabilityEnabled, sharedKeyLimits } from "@livepeer/config";

import { apiKeys, suspended } from "./api-keys";
import { customerJobStore } from "./customer-jobs";
import { getSession } from "./auth/session";
import { lateBuilderKey } from "./builder-keys";
import { characters } from "./characters";
import { origin } from "./origin";
import { preferences } from "./preferences";
import { pricingFor } from "./pricing";
import { cardSales } from "./sales";
import { conversationStore } from "./conversations";
import { env } from "./env";
import { keyNoticeStore } from "./key-notices";
import { instance } from "./instance";
import { instanceMedia } from "./media";
import { moderation } from "./moderation";
import { generationStore } from "./generations";
import { embedderFor } from "./embeddings";
import { describeApps, describeProfile } from "./models";
import { newWork } from "./updates/new-work";

/**
 * The API client for the signed-in user. Discovery is public, so it is read without a
 * credential; everything else is called on the user's behalf from the server.
 */
export async function api(): Promise<ApiClient> {
  const session = await getSession();
  if (!session) return apiFor(null);
  return apiFor({ id: session.userId, name: session.name }, "offered", await workspaceOf(session), false, session.builderKey ?? (await lateBuilderKey(session.userId)));
}

/**
 * Work a call sets off and answers before it is finished, such as the agent's decision. On a host that stops
 * between requests the host has to be told to wait for it; outside a request there is nothing to tell.
 */
function keepAlive(work: Promise<void>): void {
  try {
    after(work);
  } catch {
    // Not in a request: a script or a test. The process is there until the work is done.
  }
}

/**
 * The workspace a session is working in, or null for the personal account. The cookie only names it: the
 * provider is asked whether the person still belongs, so someone removed falls back to their own account.
 */
export async function workspaceOf(session: { userId: string; workspaceId?: string | null }): Promise<string | null> {
  if (!session.workspaceId) return null;
  // The user app's client reads the same provider (`createApiClient`'s default).
  const memberships = await mockProvider().workspaces.listForUser(session.userId);
  return memberships.some((entry) => entry.workspace.id === session.workspaceId) ? session.workspaceId : null;
}

/**
 * The API client for a known user, or the instance's default account when there is none. It lists and runs only
 * what the instance offers; `network` lists everything discovered, for comparing the two (the studio uses it to
 * tell a mode the operator withdrew from one no operator offers yet). Never run anything with a `network` client.
 * `workspaceId` is the workspace the person is working in; callers must have checked they belong (`workspaceOf`).
 * `viaApiKey` is for a workspace's API key, which has no person behind it. `builderKey` is the person's own
 * engine key, from their session: it pays for what they run, and without it nothing paid is sent. `apiKeyId` is
 * the API key the caller is, when it is one, and `keyModels` the only models that key may run. `desk` makes it the console's chat, for someone who runs the instance.
 */
export async function apiFor(user: { id: string; name: string } | null, scope: "offered" | "network" = "offered", workspaceId: string | null = null, viaApiKey = false, builderKey: string | null = null, apiKeyId: string | null = null, desk: Desk | null = null, keyModels: ReadonlyArray<string> | null = null): Promise<ApiClient> {
  const config = await instance();
  const url = config.engine?.url ?? env("ENGINE_URL");
  const mockOnly = env("MOCK_ONLY");
  const conversations = conversationStore();
  const generations = generationStore();
  const keys = apiKeys();
  const customerJobs = customerJobStore();
  const kept = characters();
  const keptPreferences = preferences();
  const sales = cardSales(config);
  return createApiClient({
    ...(url ? { engine: { url } } : {}),
    // Never with a `network` client, which lists what the instance doesn't offer and must run nothing.
    ...(builderKey && scope === "offered" ? { builderKey } : {}),
    ...(desk ? { desk } : {}),
    keyModels,
    background: keepAlive,
    newWork,
    // With no domain set and no request to go by, nobody knows it.
    origin: () => origin().catch(() => null),
    // Kept in the instance's database; for an hour after the last message unless the operator keeps chats.
    ...(conversations ? { conversations } : {}),
    keepConversations: true,
    describeApps: async (apps, current) => (await describeApps(apps, current)).data,
    describeProfile,
    // Vectors for a person's memories are made here, by the instance's own model, held to that person's limit.
    ...(user ? { embedder: () => embedderFor(user.id) } : {}),
    ...(generations ? { generations } : {}),
    // The keys people make are kept in the instance's database, and checked there.
    ...(keys ? { apiKeys: keys, apiKeysHeld: () => (user ? suspended(user.id) : Promise.resolve(false)), apiKeyId } : {}),
    // A shared key serves an app's many users, and its app can be told when something is done.
    ...(user && isSharedAccount(user.id) ? { openLimit: sharedKeyLimits(config).atOnce, noticeWanted: async () => (await keyNoticeStore()?.has(user.id)) ?? false } : {}),
    // Who a shared key's jobs are for is kept beside them, for what each customer costs.
    ...(customerJobs ? { customerJobs } : {}),
    // The characters people make are kept in the instance's database too. One the operator took down is cast by nobody but its owner.
    ...(kept ? { characters: kept, charactersHeld: () => (user ? suspended(user.id) : Promise.resolve(false)), charactersTakenDown: () => moderation().takenDown() } : {}),
    // What a person set is kept in the instance's database, and follows them to every device.
    ...(keptPreferences ? { preferences: keptPreferences } : {}),
    env: mockOnly ? { MOCK_ONLY: mockOnly } : {},
    ...(scope === "offered" ? { offers: (app: string) => isCapabilityEnabled(app, config.capabilities) } : {}),
    ...(user ? { user } : {}),
    workspaceId,
    viaApiKey,
    // Files are kept for real whatever else is mocked: in object storage, or on this instance's disk.
    media: instanceMedia,
    // On an owner's instance this is the network's price, whatever markup the config holds.
    pricing: pricingFor(config),
    ...(sales ? { sales } : {}),
  });
}

/** The signed-in person's accounts and invitations, read once per request. Null for a guest. */
export const accounts = cache(async (): Promise<Accounts | null> => {
  if (!(await getSession())) return null;
  return (await (await api()).listAccounts()).data;
});

/** The account the request acts in: the person's own, or a workspace. Null for a guest. */
export async function currentAccount(): Promise<AccountSummary | null> {
  const list = await accounts();
  return list?.accounts.find((entry) => entry.id === list.current) ?? null;
}
