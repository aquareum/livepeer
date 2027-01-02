import "server-only";

import { adminOpenToAll } from "@livepeer/config";
import { OperatorRoleRefused, createBatteriesProvider, createOperatorClient, mockProvider, operatorCan, type OperatorAction, type OperatorClient, type OperatorRole, type PaymentProvider } from "@livepeer/api-client";

import { apiKeys } from "../api-keys";
import { customerJobStore } from "../customer-jobs";
import { builderKeyStore } from "../builder-keys";
import { SIGN_IN_AGAIN, mayChange, needsRecentSignIn } from "../auth/fresh";
import { getSession } from "../auth/session";
import type { Session } from "../auth/types";
import { env } from "../env";
import { generationStore } from "../generations";
import { instance } from "../instance";
import { keyNotices } from "../key-notices";
import { personInvitations } from "../invitations";
import { pricingFor } from "../pricing";
import { instanceMedia } from "../media";
import { operators } from "../operators";
import { readerZone } from "../reader-zone";
import { restart, restartable, serverLogs } from "../server-logs";
import { updateDesk } from "../updates";
import { noteActor } from "../operator-devices/recording";
import { noteSignInTooOld } from "./change";
import { withWorkspaces, workspaceJobs } from "../workspace-store";
import { customersOf, knowsSales } from "./sales";
import { configCapabilityStore } from "./settings";

export async function pricing() {
  return pricingFor(await instance());
}

/** The payment provider this instance is configured for. `readOnly` leaves the admin token out of it. */
export async function paymentProvider(readOnly = false): Promise<PaymentProvider> {
  const url = (await instance()).engine?.url ?? env("ENGINE_URL");
  const mockOnly = env("MOCK_ONLY") === "1" || env("MOCK_ONLY") === "true";
  if ((await instance()).payments?.provider === "batteries" && url && !mockOnly) {
    const reader = env("ENGINE_READER_TOKEN");
    const admin = readOnly ? undefined : env("ENGINE_ADMIN_TOKEN");
    // The only token that can enlarge the grant. Optional: without it the grant is topped up on the host.
    const clearinghouse = readOnly ? undefined : env("ENGINE_CLEARINGHOUSE_TOKEN");
    const cardsUrl = env("CARD_PAYMENTS_URL");
    return withWorkspaces(createBatteriesProvider({ url, ...(reader ? { reader } : {}), ...(admin ? { admin } : {}), ...(clearinghouse ? { clearinghouse } : {}), ...(cardsUrl ? { cardsUrl } : {}) }));
  }
  return mockProvider();
}

/** Who is asking, and what their place on the team lets them do. */
export interface OperatorStanding {
  session: Session;
  role: OperatorRole;
}

/**
 * What a session may do in the console. The identity provider's operators are owners; everyone else has the
 * role the team list gives them now, not the one they signed in with.
 */
export async function operatorRoleOf(session: Session | null): Promise<OperatorRole | null> {
  if (session?.role !== "operator") return null;
  return session.operatorSource === "grant" ? ((await operators().granted(session.userId))?.role ?? null) : "owner";
}

/**
 * Refuses anyone who isn't a signed-in operator, and, for a change, anyone whose role doesn't allow it or
 * whose sign-in is too old for it (`needsRecentSignIn`, `mayChange`). `lasting` marks a change that can't be
 * undone, which always asks. Reading needs no action: every operator reads everything.
 */
export async function requireOperator(action?: OperatorAction, { lasting = false }: { lasting?: boolean } = {}): Promise<OperatorStanding> {
  const session = await getSession();
  const role = await operatorRoleOf(session);
  if (!session || !role) throw new Error("Operator role required");
  if (action && !operatorCan(role, action)) throw new OperatorRoleRefused();
  if (action && needsRecentSignIn(action, lasting) && !mayChange(session)) {
    // Refused all the same. Saying so lets the console keep the change while its operator confirms (`change`).
    noteSignInTooOld();
    throw new Error(SIGN_IN_AGAIN);
  }
  noteActor({ userId: session.userId, name: session.name, deviceId: null, deviceName: null });
  return { session, role };
}

/**
 * The operator's API client, for a read or for the change named. Every console read and action is guarded
 * here as well as in the proxy and the layout. A viewer's client holds no admin token, so a change that
 * slipped past a check would still be refused by the engine. Its days are the reader's own.
 */
export async function operatorApi(action?: OperatorAction): Promise<OperatorClient> {
  const { role } = await requireOperator(action);
  return build(role === "viewer", await readerZone());
}

/** Builds the operator client. Callers must have checked the operator role first. */
export function buildOperatorClient(): Promise<OperatorClient> {
  return build(false);
}

/**
 * An operator client that holds the reader token and no admin token, so it can read and change nothing. The
 * alert watcher uses it: it runs with no caller, and only ever reads.
 */
export function buildReaderClient(timeZone?: string, { logs = false }: { /** Whoever asks may read the server's log: an Owner. */ logs?: boolean } = {}): Promise<OperatorClient> {
  return build(true, timeZone, logs);
}

async function build(readOnly: boolean, timeZone?: string, logs = false): Promise<OperatorClient> {
  const config = await instance();
  const url = config.engine?.url ?? env("ENGINE_URL");
  const reader = env("ENGINE_READER_TOKEN");
  const admin = readOnly ? undefined : env("ENGINE_ADMIN_TOKEN");
  const mockOnly = env("MOCK_ONLY");
  const provider = await paymentProvider(readOnly);
  const signInHere = !adminOpenToAll(config);
  return createOperatorClient({
    ...(url ? { engine: { url, ...(reader ? { reader } : {}), ...(admin ? { admin } : {}) } } : {}),
    provider,
    timeZone,
    ...(logs ? { serverLogs } : {}),
    updates: updateDesk(!readOnly),
    restarts: { programs: restartable, ...(readOnly ? {} : { restart }) },
    env: mockOnly ? { MOCK_ONLY: mockOnly } : {},
    pricing: await pricing(),
    capabilities: configCapabilityStore(config),
    generations: generationStore() ?? undefined,
    media: instanceMedia,
    apiKeys: apiKeys() ?? undefined,
    keyNotices: keyNotices() ?? undefined,
    customerJobs: customerJobStore() ?? undefined,
    workspaceJobs: workspaceJobs() ?? undefined,
    builderKeys: builderKeyStore() ?? undefined,
    invitations: personInvitations(),
    ...(knowsSales(config, provider)
      ? { customers: async () => customersOf(signInHere, signInHere ? (await operators().operators()).map((operator) => operator.user_id) : [], signInHere ? [] : await provider.customers.list()) }
      : {}),
  });
}
