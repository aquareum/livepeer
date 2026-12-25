"use server";

import type {
  ConnectedAgent,
  Embeddings,
  MemoryDraft,
  MemoryWindowEntry,
  ApiKey,
  CapabilityRun,
  Character,
  CharacterBlock,
  CharacterCall,
  CharacterInput,
  CharacterReport,
  ResultReport,
  Conversation,
  CreatedApiKey,
  CreditBalance,
  Generation,
  GenerationRequest,
  LiveDestination,
  LiveDestinationInput,
  LiveHealth,
  LiveLook,
  LiveSession,
  LiveSessionInput,
  MediaItem,
  MediaKind,
  Money,
  Plan,
  Preferences,
  Quote,
  ReportReason,
  SendMessageInput,
  UploadRequest,
  UploadTicket,
  WorkspaceInvitation,
  WorkspaceRole,
} from "@livepeer/api-client";
import { modeOf } from "@livepeer/config";
import { ApiKeyRefused, CharacterRefused, EngineError, GenerationRefused, InputRefused, NotAllowed, NotAvailable, UploadRefused, isOperationRef } from "@livepeer/api-client";
import { generationRequestFrom } from "@livepeer/api-client/generation-request";
import { MemoryLimited, MemoryRefused, memoriesFrom, memoryWindow, textsToEmbed } from "@livepeer/api-client/memory";
import type { Outcome } from "@livepeer/user-app";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ACCOUNT_PATH, settingsPath } from "./admin-paths";
import { api, workspaceOf } from "./api";
import { alerts } from "./alerts";
import { instance } from "./instance";
import { clearSession, getSession, writeSession } from "./auth/session";
import { agentConnections } from "./agents";
import { limitFrom } from "./agents/limit";
import { moneyShown } from "./money";
import { browserSessions } from "./browser-sessions";
import { adultContent, charactersEnabled } from "./content";
import { forgetApiKeys } from "./api-keys";
import { personInvitations } from "./invitations";
import { forgetBuilderKey } from "./builder-keys";
import { devices } from "./devices";
import { moderation, reportDesk, resultReports } from "./moderation";
import { fileReport, reportableResult, wordsOf } from "./moderation/filing";

/** Every action is a signed-in user's call to one API client function. A guest is sent to sign in. */
async function client() {
  if (!(await getSession())) redirect("/sign-in");
  return await api();
}

/** A generation, or the words to show when it wasn't started or couldn't be cancelled. A thrown error's message doesn't reach the browser in production. */
export type GenerationOutcome = { generation: Generation } | { refused: string };

function refusal(cause: unknown): { refused: string } {
  if (cause instanceof GenerationRefused || cause instanceof InputRefused || cause instanceof NotAvailable) return { refused: cause.message };
  throw cause;
}

export async function createGenerationAction(request: GenerationRequest): Promise<GenerationOutcome> {
  try {
    return { generation: (await (await client()).createGeneration(request)).data };
  } catch (cause) {
    return refusal(cause);
  }
}

/** What a draft costs, for a guest too. Null when nobody is saying. */
export async function quoteGenerationAction(request: GenerationRequest): Promise<Quote | null> {
  try {
    return (await (await api()).quoteGeneration(request)).data;
  } catch {
    return null;
  }
}

export async function getGenerationAction(id: string): Promise<Generation | null> {
  return (await (await client()).getGeneration(id)).data;
}

/** What the account has waiting or being made, so a page opened again finds its work. */
export async function listOpenGenerationsAction(): Promise<Generation[]> {
  return (await (await client()).listGenerations({ open: true })).data;
}

export async function cancelGenerationAction(id: string): Promise<GenerationOutcome | null> {
  try {
    const generation = (await (await client()).cancelGeneration(id)).data;
    return generation ? { generation } : null;
  } catch (cause) {
    return refusal(cause);
  }
}

/**
 * Checks a file before the browser sends it. A refusal comes back as words to show, not as a thrown error,
 * since a thrown error's message doesn't reach the browser in production.
 */
export async function requestUploadAction(request: UploadRequest): Promise<{ ticket: UploadTicket } | { refused: string }> {
  try {
    return { ticket: (await (await client()).requestUpload(request)).data };
  } catch (cause) {
    if (cause instanceof UploadRefused) return { refused: cause.message };
    throw cause;
  }
}

/** Confirms a file the browser sent to storage has arrived, and answers with its library item. */
export async function completeUploadAction(id: string): Promise<{ item: MediaItem } | { refused: string }> {
  try {
    const item = (await (await client()).completeUpload(id)).data;
    if (!item) return { refused: "That upload took too long. Choose the file again." };
    revalidatePath("/studio/library");
    return { item };
  } catch (cause) {
    if (cause instanceof UploadRefused) return { refused: cause.message };
    throw cause;
  }
}

export async function createConversationAction(input: SendMessageInput): Promise<Conversation> {
  const { data } = await (await client()).createConversation(input);
  revalidatePath("/", "layout");
  return data;
}

export async function getConversationAction(id: string): Promise<Conversation | null> {
  return (await (await client()).getConversation(id)).data;
}

export async function sendMessageAction(id: string, input: SendMessageInput): Promise<Conversation | null> {
  return (await (await client()).sendMessage(id, input)).data;
}

/**
 * Writes memories from the end of a conversation, for the device to keep (`docs/memory.md`). Null when it can't
 * be done right now, such as with no language model on offer, and the device keeps nothing.
 */
export async function extractMemoriesAction(input: { messages: MemoryWindowEntry[]; known: string[] }): Promise<MemoryDraft[] | null> {
  try {
    return (await (await client()).extractMemories({ messages: memoryWindow(input.messages), known: memoriesFrom(input.known) })).data;
  } catch (cause) {
    if (cause instanceof NotAvailable || cause instanceof MemoryRefused || cause instanceof EngineError) return null;
    throw cause;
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

export async function searchMediaAction(filter: { query: string; kind?: MediaKind }): Promise<MediaItem[]> {
  return (await (await client()).listMedia(filter)).data;
}

export async function deleteMediaAction(id: string): Promise<boolean> {
  return (await (await client()).deleteMedia(id)).data;
}

/** Makes a character (`create_character`). `refused` says why a rule turned it away, in words to show. */
export async function createCharacterAction(input: CharacterInput): Promise<{ character: Character } | { refused: string }> {
  try {
    const { data } = await (await client()).createCharacter(input);
    revalidatePath("/studio/characters");
    return { character: data };
  } catch (cause) {
    if (cause instanceof CharacterRefused) return { refused: cause.message };
    throw cause;
  }
}

/** Changes one of the signed-in person's own characters (`update_character`). */
export async function updateCharacterAction(slug: string, change: Partial<CharacterInput>): Promise<{ character: Character } | { refused: string }> {
  try {
    const { data } = await (await client()).updateCharacter(slug, change);
    if (!data) throw new Error("Character not found");
    revalidatePath("/studio/characters");
    revalidatePath(`/studio/characters/${slug}`);
    return { character: data };
  } catch (cause) {
    if (cause instanceof CharacterRefused) return { refused: cause.message };
    throw cause;
  }
}

/** Deletes one of the signed-in person's own characters (`delete_character`). */
export async function deleteCharacterAction(slug: string): Promise<void> {
  if (!(await (await client()).deleteCharacter(slug)).data) throw new Error("Character not found");
  revalidatePath("/studio/characters");
}

/** A shared character someone else made: what can be reported or blocked. */
async function sharedCharacter(slug: string): Promise<{ userId: string; character: Character }> {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  const character = (await (await api()).getCharacter(slug)).data;
  if (!character || character.mine || !(await moderation().visible(session.userId))(character)) throw new Error("Character not found");
  return { userId: session.userId, character };
}

/** Sends a report of a shared character to the instance's operator (`report_character`). */
export async function reportCharacterAction(slug: string, reason: ReportReason, note: string | null): Promise<CharacterReport> {
  const { userId, character } = await sharedCharacter(slug);
  const words = wordsOf(reason, note);
  if (!words) throw new Error("Unknown reason");
  return fileReport(reportDesk(), await instance(), alerts(), () => moderation().report(userId, character, words.reason, words.note));
}

/** Sends a report of something the person made, or their workspace did, to the instance's operator (`report_result`). */
export async function reportResultAction(mediaId: string, reason: ReportReason, note: string | null): Promise<ResultReport> {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  const item = await reportableResult(await api(), mediaId);
  if (!item) throw new Error("Result not found");
  const words = wordsOf(reason, note);
  if (!words) throw new Error("Unknown reason");
  const workspaceId = await workspaceOf(session);
  return fileReport(reportDesk(), await instance(), alerts(), () => resultReports().report({ id: session.userId, workspaceId, key: null }, item, { ...words, endUser: null }));
}

/** Hides a shared character and everything by its author from the person (`block_character`). */
export async function blockCharacterAction(slug: string): Promise<CharacterBlock> {
  const { userId, character } = await sharedCharacter(slug);
  const blocked = await moderation().block(userId, character);
  revalidatePath("/studio/characters");
  return blocked;
}

/** Deletes the signed-in person's account (`delete_account`): their phones and browsers are signed out, their blocks and their engine key forgotten. */
export async function deleteAccountAction(): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  await (await api()).deleteAccount();
  await devices().revokeAll(session.userId);
  await browserSessions().endAll(session.userId);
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

/** Sets the most one of the person's agents may spend in a month (`set_agent_limit`), as typed. Null when it couldn't be. */
export async function setAgentLimitAction(id: string, typed: string): Promise<ConnectedAgent | null> {
  const session = await getSession();
  if (!session) redirect("/sign-in?next=%2Fconnect");
  const credits = limitFrom(typed, moneyShown(await instance()));
  return credits === undefined ? null : agentConnections().setLimit(session.userId, id, credits);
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
export type ApiKeyOutcome = { key: CreatedApiKey } | { refused: string };

export async function createApiKeyAction(label: string): Promise<ApiKeyOutcome> {
  try {
    return { key: (await (await client()).createApiKey(label)).data };
  } catch (cause) {
    if (cause instanceof ApiKeyRefused || cause instanceof NotAllowed) return { refused: cause.message };
    throw cause;
  }
}

export async function revokeApiKeyAction(id: string): Promise<ApiKey | null> {
  return (await (await client()).revokeApiKey(id)).data;
}

/** A capability's answer, or the words to show when it wasn't run. */
export type CapabilityRunOutcome = { run: CapabilityRun } | { refused: string };

export async function runCapabilityAction(app: string, request: unknown): Promise<CapabilityRunOutcome> {
  try {
    return { run: (await (await client()).runCapability(app, request)).data };
  } catch (cause) {
    return refusal(cause);
  }
}

/** The same for a picture or a video, which is started here and followed until it is made. */
export async function makeInPlaygroundAction(app: string, kind: "image" | "video", request: Record<string, unknown>): Promise<GenerationOutcome> {
  return createGenerationAction(generationRequestFrom(kind === "image" ? "image" : "video", app, request));
}

export async function quoteInPlaygroundAction(app: string, kind: "image" | "video", request: Record<string, unknown>): Promise<Quote | null> {
  return quoteGenerationAction(generationRequestFrom(kind === "image" ? "image" : "video", app, request));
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

export async function changePlanAction(planId: string | null): Promise<Plan | null> {
  await selling();
  return (await (await client()).changePlan(planId)).data;
}

export async function listMediaAction(): Promise<MediaItem[]> {
  return (await (await client()).listMedia()).data;
}

/** The characters a user can put in a video: their own first, then public ones, mature only if shown. */
export async function listCastableCharactersAction(): Promise<Character[]> {
  const api = await client();
  if (!await charactersEnabled()) return [];
  const { shown } = await adultContent(api);
  const [mine, shared] = await Promise.all([
    api.listCharacters({ scope: "mine", includeMature: shown }),
    api.listCharacters({ scope: "public", includeMature: shown }),
  ]);
  const own = new Set(mine.data.map((entry) => entry.slug));
  const visible = await moderation().visible((await getSession())?.userId ?? null);
  return [...mine.data, ...shared.data.filter((entry) => !own.has(entry.slug))].filter(visible);
}

export async function saveLiveLookAction(input: { name: string; prompt: string }): Promise<LiveLook> {
  return (await (await client()).saveLiveLook(input)).data;
}

export async function addLiveDestinationAction(input: LiveDestinationInput): Promise<LiveDestination> {
  return (await (await client()).addLiveDestination(input)).data;
}

export async function removeLiveDestinationAction(id: string): Promise<boolean> {
  return (await (await client()).removeLiveDestination(id)).data;
}

export async function startLiveSessionAction(input: LiveSessionInput): Promise<LiveSession> {
  return (await (await client()).startLiveSession(input)).data;
}

export async function updateLiveSessionAction(id: string, prompt: string): Promise<LiveSession | null> {
  return (await (await client()).updateLiveSession(id, prompt)).data;
}

export async function stopLiveSessionAction(id: string): Promise<LiveSession | null> {
  return (await (await client()).stopLiveSession(id)).data;
}

export async function getLiveHealthAction(id: string): Promise<LiveHealth | null> {
  return (await (await client()).getLiveHealth(id)).data;
}

export async function startCallAction(slug: string, mode: CharacterCall["mode"]): Promise<CharacterCall> {
  return (await (await client()).startCall(slug, mode)).data;
}

export async function endCallAction(id: string): Promise<CharacterCall | null> {
  return (await (await client()).endCall(id)).data;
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

/** Points the session at an account the person belongs to. Null is their personal account. */
async function enter(workspaceId: string | null): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  await writeSession({ ...session, workspaceId });
  revalidatePath("/", "layout");
}

/** Switches the account the person is working in: their own, or a workspace they belong to (`listAccounts`). */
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
  for (const account of ["/studio/settings", ACCOUNT_PATH, "/settings"]) revalidatePath(`${account}/workspace`);
}

export async function renameWorkspaceAction(name: string): Promise<Outcome<string>> {
  const result = await outcome(async (api) => (await api.renameWorkspace(name)).data.name);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function inviteMemberAction(input: { email: string; role: Exclude<WorkspaceRole, "owner"> }): Promise<Outcome<WorkspaceInvitation>> {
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

export async function removeMemberAction(userId: string): Promise<Outcome<boolean>> {
  const result = await outcome(async (api) => (await api.removeMember(userId)).data);
  if (result.ok) revalidateWorkspace();
  return result;
}

/** Leaves the current workspace and goes back to the personal account. */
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
