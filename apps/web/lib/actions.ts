"use server";

import type {
  ConnectedAgent,
  Embeddings,
  ApiKey,
  CapabilityRun,
  RunCost,
  CreatedApiKey,
  SpendingLimits,
  CreditBalance,
  CreditPurchase,
  Generation,
  GenerationRequest,
  Money,
  Plan,
  Preferences,
  Quote,
  WorkspaceInvitation,
  WorkspaceRole,
} from "@livepeer/api-client";
import { modeOf } from "@livepeer/config";
import { ApiKeyRefused, GenerationRefused, InputRefused, NotAllowed, NotAvailable, isOperationRef } from "@livepeer/api-client";
import { MemoryLimited, MemoryRefused, textsToEmbed } from "@livepeer/api-client/memory";
import { askedFor, type KeyTerms, type Outcome, type TypedLimits } from "@livepeer/user-app";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ACCOUNT_PATH, settingsPath } from "./admin-paths";
import { api, workspaceOf } from "./api";
import { instance } from "./instance";
import { clearSession, getSession, writeSession } from "./auth/session";
import { agentConnections } from "./agents";
import { limitFrom } from "./agents/limit";
import { moneyShown } from "./money";
import { browserSessions } from "./browser-sessions";
import { forgetApiKeys } from "./api-keys";
import { personInvitations } from "./invitations";
import { forgetBuilderKey } from "./builder-keys";
import { devices } from "./devices";
import { moderation, resultReports } from "./moderation";
import { passkeys } from "./passkeys";

/** Every action is a signed-in user's call to one API client function. A guest is sent to sign in. */
async function client() {
  if (!(await getSession())) redirect("/sign-in");
  return await api();
}

/** A generation, or the words to show when it wasn't started or couldn't be cancelled. A thrown error's message doesn't reach the browser in production. */
type GenerationOutcome = { generation: Generation } | { refused: string };

function refusal(cause: unknown): { refused: string } {
  if (cause instanceof GenerationRefused || cause instanceof InputRefused || cause instanceof NotAvailable) return { refused: cause.message };
  throw cause;
}

async function createGenerationAction(request: GenerationRequest): Promise<GenerationOutcome> {
  try {
    return { generation: (await (await client()).createGeneration(request)).data };
  } catch (cause) {
    return refusal(cause);
  }
}

/** What a draft costs, for a guest too. Null when nobody is saying. */
async function quoteGenerationAction(request: GenerationRequest): Promise<Quote | null> {
  try {
    return (await (await api()).quoteGeneration(request)).data;
  } catch {
    return null;
  }
}

/** Vectors for a device's memories and messages. Null when they couldn't be made, and the device searches by keyword. */
export async function embedTextsAction(texts: string[]): Promise<Embeddings | null> {
  try {
    return (await (await client()).embedTexts(textsToEmbed(texts))).data;
  } catch (cause) {
    if (cause instanceof MemoryRefused || cause instanceof MemoryLimited) return null;
    throw cause;
  }
}

/** Deletes the signed-in person's account (`delete_account`): their phones and browsers are signed out, their blocks and their engine key forgotten. */
export async function deleteAccountAction(): Promise<Outcome | void> {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  const deleted = await (await api()).deleteAccount().catch((cause: unknown) => {
    if (cause instanceof NotAllowed) return cause;
    throw cause;
  });
  if (deleted instanceof NotAllowed) return { ok: false, error: deleted.message };
  await devices().revokeAll(session.userId);
  await browserSessions().endAll(session.userId);
  await passkeys().forget(session.userId);
  await moderation().forget(session.userId);
  await resultReports().forget(session.userId);
  await forgetBuilderKey(session.userId);
  await forgetApiKeys(session.userId);
  await agentConnections().endAll(session.userId);
  await personInvitations().forget(session.userId);
  await clearSession();
  redirect("/");
}

/** Signs one of the person's phones or tablets out (`revoke_device`). */
export async function revokeDeviceAction(id: string): Promise<boolean> {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return devices().revoke(session.userId, id);
}

/** Disconnects one of the person's agents (`disconnect_agent`). */
export async function disconnectAgentAction(id: string): Promise<boolean> {
  const session = await getSession();
  if (!session) redirect("/sign-in?next=%2Fconnect");
  return agentConnections().revoke(session.userId, id);
}

/** Sets the most one of the person's agents may spend in a month and in a day (`set_agent_limit`), as typed. Null when it couldn't be. */
export async function setAgentLimitAction(id: string, typed: TypedLimits): Promise<ConnectedAgent | null> {
  const session = await getSession();
  if (!session) redirect("/sign-in?next=%2Fconnect");
  const limits = await limitsFrom(typed);
  return limits && agentConnections().setLimit(session.userId, id, limits);
}

/** Two limits as someone typed them, in credits. Null when one isn't an amount. */
async function limitsFrom(typed: TypedLimits): Promise<SpendingLimits | null> {
  const money = moneyShown(await instance());
  const [limitCredits, dailyLimitCredits] = [limitFrom(typed.month, money), limitFrom(typed.day, money)];
  return limitCredits === undefined || dailyLimitCredits === undefined ? null : { limitCredits, dailyLimitCredits };
}

/** Signs one of the person's other browsers out (`revoke_browser_session`). */
export async function revokeBrowserAction(id: string): Promise<boolean> {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return browserSessions().revoke(session.userId, id);
}

/** Signs the person out of every browser but this one (`revoke_other_browser_sessions`). Answers whether it was done. */
export async function revokeOtherBrowsersAction(): Promise<boolean> {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  await browserSessions().revokeOthers(session.userId, session.id);
  return true;
}

/** A new key, or the words to show when it wasn't made. A thrown error's message doesn't reach the browser in production. */
type ApiKeyOutcome = { key: CreatedApiKey } | { refused: string };

/** `typed` is the most it may spend, as typed: empty for no limit (`createApiKey`). */
export async function createApiKeyAction(label: string, typed: TypedLimits, terms: KeyTerms): Promise<ApiKeyOutcome> {
  try {
    const limits = await limitsFrom(typed);
    if (!limits) return { refused: "That spending limit isn’t an amount." };
    return { key: (await (await client()).createApiKey(label, { ...limits, expiresAt: terms.expiresAt, models: terms.models })).data };
  } catch (cause) {
    if (cause instanceof ApiKeyRefused || cause instanceof NotAllowed) return { refused: cause.message };
    throw cause;
  }
}

/** Changes what one of the person's keys is held to (`changeApiKey`): what it may spend, as typed, when it ends and what it may run. */
export async function changeApiKeyAction(id: string, typed: Partial<TypedLimits> | null, terms: Partial<KeyTerms>): Promise<{ key: ApiKey } | { refused: string }> {
  try {
    // Limits nobody touched aren't sent, so they stay exactly as they are.
    const read = await limitsFrom({ month: typed?.month ?? "", day: typed?.day ?? "" });
    if (!read) return { refused: "That spending limit isn’t an amount." };
    const limits = { ...(typed?.month === undefined ? {} : { limitCredits: read.limitCredits }), ...(typed?.day === undefined ? {} : { dailyLimitCredits: read.dailyLimitCredits }) };
    const key = (await (await client()).changeApiKey(id, { ...limits, expiresAt: terms.expiresAt, models: terms.models })).data;
    return key ? { key } : { refused: "That key isn’t here any more." };
  } catch (cause) {
    if (cause instanceof ApiKeyRefused || cause instanceof NotAllowed) return { refused: cause.message };
    throw cause;
  }
}

/** Puts a new key in the place of one of the person's (`replaceApiKey`). With `keepOld` the old one works for another day. */
export async function replaceApiKeyAction(id: string, keepOld: boolean): Promise<ApiKeyOutcome> {
  try {
    const key = (await (await client()).replaceApiKey(id, keepOld === true)).data;
    return key ? { key } : { refused: "That key isn’t here any more." };
  } catch (cause) {
    if (cause instanceof ApiKeyRefused || cause instanceof NotAllowed) return { refused: cause.message };
    throw cause;
  }
}

/** How one of the reader's keys stands now, for a page waiting to see it used (`listApiKeys`). */
export async function readApiKeyAction(id: string): Promise<ApiKey | null> {
  return (await (await client()).listApiKeys()).data.find((key) => key.id === id) ?? null;
}

export async function revokeApiKeyAction(id: string): Promise<ApiKey | null> {
  return (await (await client()).revokeApiKey(id)).data;
}

/** Whether someone has moved to another workspace since the page they are on was drawn, in another tab. */
async function movedFrom(workspace: string | null): Promise<boolean> {
  const session = await getSession();
  return session !== null && workspace !== null && (await workspaceOf(session)) !== workspace;
}
const MOVED = { refused: "You moved to another workspace in another tab. Reload this page to go on." };

/** A capability's answer, or the words to show when it wasn't run. */
type CapabilityRunOutcome = { run: CapabilityRun } | { refused: string };

export async function runCapabilityAction(workspace: string | null, app: string, request: unknown): Promise<CapabilityRunOutcome> {
  if (await movedFrom(workspace)) return MOVED;
  try {
    return { run: (await (await client()).runCapability(app, request)).data };
  } catch (cause) {
    return refusal(cause);
  }
}

export async function getRunCostAction(jobId: string): Promise<RunCost | null> {
  return (await (await client()).getRunCost(jobId)).data;
}

/** The same for a picture or a video, which is started here and followed until it is made. */
export async function makeInPlaygroundAction(workspace: string | null, app: string, kind: "image" | "video", request: Record<string, unknown>): Promise<GenerationOutcome> {
  if (await movedFrom(workspace)) return MOVED;
  return createGenerationAction(askedFor(app, kind, request));
}

export async function quoteInPlaygroundAction(app: string, kind: "image" | "video", request: Record<string, unknown>): Promise<Quote | null> {
  return quoteGenerationAction(askedFor(app, kind, request));
}

export async function updatePreferencesAction(patch: Partial<Preferences>): Promise<Preferences> {
  return (await (await client()).updatePreferences(patch)).data;
}

/** The reference a page made for one purchase, so a purchase tried again is the same one. */
function checkedRef(value: unknown): string {
  if (!isOperationRef(value)) throw new Error("That purchase can't be identified. Reload the page and try again.");
  return value;
}

/** Where the owner pays there is nothing to buy. The page isn't offered, and asking anyway is refused here. */
async function selling(): Promise<void> {
  if (modeOf(await instance()) !== "merchant") throw new Error("Nothing is sold on this instance. Whoever runs it sets what you can spend.");
}

export async function buyCreditPackAction(packId: string, operationRef: string): Promise<CreditBalance> {
  await selling();
  return (await (await client()).buyCreditPack(packId, checkedRef(operationRef))).data;
}

export async function buyCreditsAction(amount: Money, operationRef: string): Promise<CreditBalance> {
  await selling();
  return (await (await client()).buyCredits(amount, checkedRef(operationRef))).data;
}

/** Opens Stripe's page to buy credits on, or says why it can't. Nothing is charged by asking. */
export async function startPurchaseAction(amount: Money, operationRef: string): Promise<Outcome<{ url: string }>> {
  await selling();
  const ref = checkedRef(operationRef);
  return outcome(async (api) => ({ url: (await api.startPurchase({ amount, returnPath: `${settingsPath(await instance())}/plan`, operationRef: ref })).data.url }));
}

export async function readPurchaseAction(id: string): Promise<CreditPurchase | null> {
  return (await (await client()).getPurchase(id)).data;
}

export async function changePlanAction(planId: string | null): Promise<Plan | null> {
  await selling();
  return (await (await client()).changePlan(planId)).data;
}

/**
 * Workspace actions answer with an `Outcome`: a refusal comes back as words to show, not as a thrown error,
 * since a thrown error's message doesn't reach the browser in production.
 */
async function outcome<T>(run: (api: Awaited<ReturnType<typeof client>>) => Promise<T>): Promise<Outcome<T>> {
  const api = await client();
  try {
    return { ok: true, data: await run(api) };
  } catch (cause) {
    // The API client and the provider refuse in sentences written for the person.
    return { ok: false, error: cause instanceof Error && cause.message ? cause.message : "That didn't work. Try again." };
  }
}

/** Points the session at a workspace the person belongs to. Null is the one they start in. */
async function enter(workspaceId: string | null): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  await writeSession({ ...session, workspaceId });
  revalidatePath("/", "layout");
}

/** Switches the workspace the person is working in (`listAccounts`). */
export async function switchAccountAction(accountId: string): Promise<void> {
  const api = await client();
  const { accounts } = (await api.listAccounts()).data;
  const target = accounts.find((entry) => entry.id === accountId);
  if (!target) throw new Error("You don't belong to that account.");
  await enter(target.kind === "workspace" ? target.id : null);
  redirect("/");
}

/** Creates a workspace and starts working in it. */
export async function createWorkspaceAction(name: string): Promise<Outcome> {
  const created = await outcome(async (api) => (await api.createWorkspace(name)).data);
  if (!created.ok) return created;
  await enter(created.data.id);
  redirect(`${settingsPath(await instance())}/workspace`);
}

/** The workspace's page is in every shell that has a person's account. */
function revalidateWorkspace(): void {
  for (const account of [ACCOUNT_PATH, "/settings"]) revalidatePath(`${account}/workspace`);
}

export async function renameWorkspaceAction(name: string): Promise<Outcome<string>> {
  const result = await outcome(async (api) => (await api.renameWorkspace(name)).data.name);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function inviteMemberAction(input: { email: string | null; role: Exclude<WorkspaceRole, "owner"> }): Promise<Outcome<WorkspaceInvitation>> {
  const result = await outcome(async (api) => (await api.inviteMember(input)).data);
  if (result.ok) revalidateWorkspace();
  return result;
}

export async function revokeInvitationAction(invitationId: string): Promise<Outcome<boolean>> {
  const result = await outcome(async (api) => (await api.revokeInvitation(invitationId)).data);
  if (result.ok) revalidateWorkspace();
  return result;
}

/** Joins the workspace an invitation is for and starts working in it. */
export async function acceptInvitationAction(token: string): Promise<Outcome> {
  const joined = await outcome(async (api) => (await api.acceptInvitation(token)).data);
  if (!joined.ok) return joined;
  await enter(joined.data.id);
  redirect(`${settingsPath(await instance())}/workspace`);
}

export async function declineInvitationAction(token: string): Promise<Outcome<boolean>> {
  const result = await outcome(async (api) => (await api.declineInvitation(token)).data);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function setMemberRoleAction(userId: string, role: Exclude<WorkspaceRole, "owner">): Promise<Outcome<WorkspaceRole>> {
  const result = await outcome(async (api) => (await api.setMemberRole(userId, role)).data.role);
  if (result.ok) revalidateWorkspace();
  return result;
}

/** Sets the most someone may spend in the workspace in a month, as typed. Empty takes it away. */
export async function setMemberLimitAction(userId: string, typed: string): Promise<Outcome> {
  const credits = limitFrom(typed, moneyShown(await instance()));
  if (credits === undefined) return { ok: false, error: "That isn’t an amount." };
  const result = await outcome(async (api) => (await api.setMemberLimit(userId, credits)).data);
  if (!result.ok) return result;
  revalidateWorkspace();
  return { ok: true, data: null };
}

export async function removeMemberAction(userId: string): Promise<Outcome<boolean>> {
  const result = await outcome(async (api) => (await api.removeMember(userId)).data);
  if (result.ok) revalidateWorkspace();
  return result;
}

/** Leaves the current workspace and goes back to the person's own. */
export async function leaveWorkspaceAction(): Promise<Outcome> {
  const left = await outcome(async (api) => (await api.leaveWorkspace()).data);
  if (!left.ok) return left;
  await enter(null);
  redirect("/");
}

export async function transferOwnershipAction(toUserId: string): Promise<Outcome<string>> {
  const result = await outcome(async (api) => (await api.transferOwnership(toUserId)).data.owner_id);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
