"use server";

import type { CreditPurchase, KeyChange, PlanAndCredits } from "@livepeer/api-client";
import type {
  ApiKey,
  CapabilityRun,
  Character,
  CharacterCall,
  CharacterInput,
  ConnectedAgent,
  Conversation,
  CreatedApiKey,
  CreditBalance,
  Embeddings,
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
  MemoryDraft,
  MemoryWindowEntry,
  Preferences,
  Quote,
  ReportReason,
  RunCost,
  SendMessageInput,
  UploadRequest,
  UploadTicket,
} from "@livepeer/api-client/types";
import type { Money, WorkspaceInvitation, WorkspaceRole } from "@livepeer/api-client/provider";
import type { KeyTerms, Outcome, ReplyToReport, TypedLimits } from "@livepeer/user-app";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import * as api from "./api";
import { limitFrom } from "./limit";
import { addresses } from "./addresses";
import { sessionCookie } from "./session";

/** What the screens can do: one call each to the instance's public API. */

type Refusal = { refused: string };
type Role = Exclude<WorkspaceRole, "owner">;

/** Someone the instance no longer knows is told so, instead of seeing what they asked for fail. A guest is asked to sign in. */
async function forPerson<T>(work: Promise<T>): Promise<T> {
  const done = await work.then((value) => ({ value }), (cause: unknown) => ({ cause }));
  if ("value" in done) return done.value;
  if (!api.signedOut(done.cause)) throw done.cause;
  const jar = await cookies();
  const name = sessionCookie(await addresses());
  const was = jar.has(name);
  jar.delete(name);
  redirect(`/studio/signed-out?notice=${was ? "ended" : "guest"}`);
}

/** A refusal comes back as words to show. A thrown error's message doesn't reach the browser in production. */
async function orRefusal<T extends object>(work: Promise<T>): Promise<T | Refusal> {
  try {
    return await forPerson(work);
  } catch (cause) {
    const refused = api.wordsFor(cause);
    if (refused === null) throw cause;
    return { refused };
  }
}

export async function createGenerationAction(workspace: string | null, request: GenerationRequest): Promise<{ generation: Generation } | Refusal> {
  return orRefusal(api.createGeneration(request, workspace).then((generation) => ({ generation })));
}

/** Runs a model with a request as it was written. */
export async function runCapabilityAction(workspace: string | null, app: string, request: Record<string, unknown>): Promise<{ run: CapabilityRun } | Refusal> {
  return orRefusal(api.runCapability(app, request, workspace).then((run) => ({ run })));
}

export async function getRunCostAction(jobId: string): Promise<RunCost | null> {
  return forPerson(api.runCost(jobId));
}

/** What a draft costs, for a guest too, or why it can't be made as it is. Null when nobody is saying. */
export async function quoteGenerationAction(request: GenerationRequest): Promise<Quote | Refusal | null> {
  return api.quote(request).catch((cause: unknown) => {
    const refused = api.wordsFor(cause);
    return refused === null ? null : { refused };
  });
}

export async function getGenerationAction(id: string): Promise<Generation | null> {
  return forPerson(api.generation(id));
}

/** What the account has waiting or being made, so a page opened again finds its work. */
export async function listOpenGenerationsAction(): Promise<Generation[]> {
  return forPerson(api.openGenerations());
}

export async function cancelGenerationAction(id: string): Promise<{ generation: Generation } | Refusal | null> {
  const done = await orRefusal(api.cancelGeneration(id).then((generation) => ({ generation })));
  return "refused" in done ? done : done.generation && { generation: done.generation };
}

/** Checks a file before the browser sends it, and answers with where to. */
export async function requestUploadAction(request: UploadRequest): Promise<{ ticket: UploadTicket } | Refusal> {
  return orRefusal(api.requestUpload(request).then((ticket) => ({ ticket })));
}

/** Confirms a file the browser sent to storage has arrived, and answers with its library item. */
export async function completeUploadAction(id: string): Promise<{ item: MediaItem } | Refusal> {
  const done = await orRefusal(api.completeUpload(id).then((item) => ({ item })));
  if ("refused" in done) return done;
  if (!done.item) return { refused: "That upload took too long. Choose the file again." };
  return { item: done.item };
}

export async function createConversationAction(workspace: string | null, input: SendMessageInput): Promise<Conversation> {
  return forPerson(api.createConversation(input, workspace));
}

export async function getConversationAction(id: string): Promise<Conversation | null> {
  return forPerson(api.conversation(id));
}

export async function sendMessageAction(workspace: string | null, id: string, input: SendMessageInput): Promise<Conversation | null> {
  return forPerson(api.sendMessage(id, input, workspace));
}

/** Writes memories from the end of a conversation, for the device to keep. Null when it can't be done right now, and the device keeps nothing. */
export async function extractMemoriesAction(input: { messages: MemoryWindowEntry[]; known: string[] }): Promise<MemoryDraft[] | null> {
  return forPerson(api.extractMemories(input)).catch(unlessRefused);
}

/** Vectors for a device's memories and messages. Null when they couldn't be made, and the device searches by keyword. */
export async function embedTextsAction(texts: string[]): Promise<Embeddings | null> {
  return forPerson(api.embedTexts(texts)).catch(unlessRefused);
}

function unlessRefused(cause: unknown): null {
  if (cause instanceof api.Refused) return null;
  throw cause;
}

export async function listMediaAction(): Promise<MediaItem[]> {
  return forPerson(api.library());
}

export async function searchMediaAction(filter: { query: string; kind?: MediaKind }): Promise<MediaItem[]> {
  return forPerson(api.library(filter));
}

export async function deleteMediaAction(id: string): Promise<boolean> {
  return forPerson(api.remove(id));
}

/** Shows something they made to everyone in their workspace, or takes it back. */
export async function shareMediaAction(id: string, shared: boolean): Promise<boolean> {
  return (await forPerson(api.share(id, shared))) !== null;
}

/** What came of a report: null once the instance has it, or why it wouldn't take it. */
async function reported(work: Promise<unknown>): Promise<Refusal | null> {
  const sent = await orRefusal(work.then(() => ({})));
  return "refused" in sent ? sent : null;
}

/** Sends a report of something the person made, or their workspace did, to whoever runs the instance. */
export async function reportResultAction(mediaId: string, reason: ReportReason, note: string | null): Promise<Refusal | null> {
  return reported(api.report(mediaId, reason, note));
}

/** Sends a report of one of the agent's replies to whoever runs the instance. */
export async function reportReplyAction(reply: ReplyToReport, reason: ReportReason, note: string | null): Promise<Refusal | null> {
  return reported(api.reportReply(reply, reason, note));
}

/** The characters a person can put in a video: their own first, then the shared ones. */
export async function listCastableCharactersAction(): Promise<Character[]> {
  const [mine, shared] = await forPerson(Promise.all([api.characters("mine"), api.characters("public")]));
  const own = new Set(mine.map((entry) => entry.slug));
  return [...mine, ...shared.filter((entry) => !own.has(entry.slug))];
}

export async function createCharacterAction(input: CharacterInput): Promise<{ character: Character } | Refusal> {
  const made = await orRefusal(api.createCharacter(input).then((character) => ({ character })));
  revalidatePath("/studio/characters");
  return made;
}

export async function updateCharacterAction(slug: string, change: Partial<CharacterInput>): Promise<{ character: Character } | Refusal> {
  const changed = await orRefusal(api.updateCharacter(slug, change).then((character) => ({ character })));
  revalidatePath("/studio/characters", "layout");
  return changed;
}

export async function deleteCharacterAction(slug: string): Promise<void> {
  await forPerson(api.deleteCharacter(slug));
  revalidatePath("/studio/characters");
}

/** Sends a report of a shared character to whoever runs the instance. */
export async function reportCharacterAction(slug: string, reason: ReportReason, note: string | null): Promise<Refusal | null> {
  return reported(api.reportCharacter(slug, reason, note));
}

/** Hides a shared character and everything by its author from the person. */
export async function blockCharacterAction(slug: string): Promise<void> {
  await forPerson(api.blockCharacter(slug));
  revalidatePath("/studio/characters");
}

export async function startCallAction(workspace: string | null, slug: string, mode: CharacterCall["mode"]): Promise<CharacterCall> {
  return forPerson(api.startCall(slug, mode, workspace));
}

export async function endCallAction(id: string): Promise<CharacterCall | null> {
  return forPerson(api.endCall(id));
}

export async function saveLiveLookAction(input: { name: string; prompt: string }): Promise<LiveLook> {
  return forPerson(api.saveLook(input));
}

export async function addLiveDestinationAction(input: LiveDestinationInput): Promise<LiveDestination> {
  return forPerson(api.addDestination(input));
}

export async function removeLiveDestinationAction(id: string): Promise<boolean> {
  return forPerson(api.removeDestination(id));
}

export async function startLiveSessionAction(workspace: string | null, input: LiveSessionInput): Promise<LiveSession> {
  return forPerson(api.openSession(input, workspace));
}

export async function updateLiveSessionAction(id: string, prompt: string): Promise<LiveSession | null> {
  return forPerson(api.updateSession(id, prompt));
}

export async function stopLiveSessionAction(id: string): Promise<LiveSession | null> {
  return forPerson(api.closeSession(id));
}

export async function getLiveHealthAction(id: string): Promise<LiveHealth | null> {
  return forPerson(api.sessionHealth(id));
}

export async function updatePreferencesAction(patch: Partial<Preferences>): Promise<Preferences> {
  const saved = await forPerson(api.updatePreferences(patch));
  // The browser keeps pages it has opened, and most of them go by these.
  revalidatePath("/studio", "layout");
  return saved;
}

export async function buyCreditPackAction(packId: string, operationRef: string): Promise<CreditBalance> {
  return forPerson(api.buyPack(packId, operationRef));
}

export async function buyCreditsAction(amount: Money, operationRef: string): Promise<CreditBalance> {
  return forPerson(api.buyCredits(amount, operationRef));
}

/** Opens Stripe's page to buy credits on, or says why it can't. Nothing is charged by asking. */
export async function startPurchaseAction(amount: Money, operationRef: string): Promise<Outcome<{ url: string }>> {
  const page = await orRefusal(api.startPurchase(amount, operationRef));
  if ("refused" in page) return { ok: false, error: page.refused };
  // The browser is sent there, so it has to be a page: an instance somebody chose could answer with anything.
  const { protocol, origin } = new URL(page.url);
  if (protocol !== "https:" && origin !== (await addresses()).instance) throw new Error("The instance's page to pay on isn't one.");
  return { ok: true, data: { url: page.url } };
}

export async function readPurchaseAction(id: string): Promise<CreditPurchase | null> {
  return forPerson(api.purchase(id));
}

export async function changePlanAction(planId: string | null): Promise<PlanAndCredits["plan"]> {
  return (await forPerson(api.changePlan(planId))).plan;
}

/** Signs one of the person's phones or tablets out. */
export async function revokeDeviceAction(id: string): Promise<boolean> {
  return forPerson(api.signOutPhone(id));
}

/** Signs one of the person's other browsers out. */
export async function revokeBrowserAction(id: string): Promise<boolean> {
  return forPerson(api.signOutBrowser(id));
}

/** Signs the person out of every browser but this one. Answers whether it was done. */
export async function revokeOtherBrowsersAction(): Promise<boolean> {
  await forPerson(api.signOutOtherBrowsers());
  return true;
}

export async function disconnectAgentAction(id: string): Promise<boolean> {
  return forPerson(api.disconnectAgent(id));
}

/** Sets the most one of the person's agents may spend in a month and in a day, as typed. Null when it couldn't be. */
export async function setAgentLimitAction(id: string, typed: TypedLimits): Promise<ConnectedAgent | null> {
  const instance = await api.instance();
  const [month, day] = [limitFrom(typed.month, instance), limitFrom(typed.day, instance)];
  if (month === undefined || day === undefined) return null;
  return forPerson(api.limitAgent(id, month, day)).catch(unlessRefused);
}

const NOT_AN_AMOUNT = { refused: "That spending limit isn’t an amount." };

/** Makes an API key (`create_api_key`). `typed` is the most it may spend, as typed: empty for no limit. */
export async function createApiKeyAction(label: string, typed: TypedLimits, { expiresAt, models }: KeyTerms): Promise<{ key: CreatedApiKey } | Refusal> {
  const instance = await api.instance();
  const [limitCredits, dailyLimitCredits] = [limitFrom(typed.month, instance), limitFrom(typed.day, instance)];
  if (limitCredits === undefined || dailyLimitCredits === undefined) return NOT_AN_AMOUNT;
  return orRefusal(api.createApiKey(label, { limitCredits, dailyLimitCredits, expiresAt, models }).then((key) => ({ key })));
}

/** Changes what one of the person's keys is held to (`change_api_key`). What nobody touched isn't sent, so it stays exactly as it is. */
export async function changeApiKeyAction(id: string, typed: Partial<TypedLimits> | null, terms: Partial<KeyTerms>): Promise<{ key: ApiKey } | Refusal> {
  const instance = await api.instance();
  const change: KeyChange = { ...terms };
  for (const [given, name] of [[typed?.month, "limitCredits"], [typed?.day, "dailyLimitCredits"]] as const) {
    if (given === undefined) continue;
    const credits = limitFrom(given, instance);
    if (credits === undefined) return NOT_AN_AMOUNT;
    change[name] = credits;
  }
  return orRefusal(api.changeApiKey(id, change).then((key) => ({ key })));
}

/** Puts a new key in the place of one of the person's (`replace_api_key`). With `keepOld` the old one works for another day. */
export async function replaceApiKeyAction(id: string, keepOld: boolean): Promise<{ key: CreatedApiKey } | Refusal> {
  return orRefusal(api.replaceApiKey(id, keepOld === true).then((key) => ({ key })));
}

/** How one of the person's keys stands now, for a page waiting to see it used (`list_api_keys`). */
export async function readApiKeyAction(id: string): Promise<ApiKey | null> {
  return (await forPerson(api.apiKeys()))?.keys.find((key) => key.id === id) ?? null;
}

export async function revokeApiKeyAction(id: string): Promise<ApiKey | null> {
  return forPerson(api.revokeApiKey(id));
}

/** Deletes the person's account and everything the instance holds for it, and signs them out here. */
export async function deleteAccountAction(): Promise<Outcome | void> {
  const deleted = await outcome(api.deleteAccount());
  if (!deleted.ok) return deleted;
  (await cookies()).delete(sessionCookie(await addresses()));
  redirect("/studio/signed-out?notice=deleted");
}

/** Workspace actions answer with an `Outcome`, the shape their screens read. */
async function outcome<T>(work: Promise<T>): Promise<Outcome<T>> {
  try {
    return { ok: true, data: await forPerson(work) };
  } catch (cause) {
    const error = api.wordsFor(cause);
    if (error === null) throw cause;
    return { ok: false, error };
  }
}

const WORKSPACE_PAGE = "/studio/settings/workspace";

/** Moves the person to another account they belong to. Everything on every page is that account's, so all of it is read again. */
export async function switchAccountAction(accountId: string): Promise<void> {
  await forPerson(api.switchAccount(accountId));
  revalidatePath("/", "layout");
  redirect("/studio");
}

/** Creates a workspace and starts working in it. */
export async function createWorkspaceAction(name: string): Promise<Outcome> {
  const created = await outcome(api.createWorkspace(name));
  if (!created.ok) return created;
  revalidatePath("/", "layout");
  redirect(WORKSPACE_PAGE);
}

/** Joins the workspace an invitation is for and starts working in it. */
export async function acceptInvitationAction(id: string): Promise<Outcome> {
  const joined = await outcome(api.acceptInvitation(id));
  if (!joined.ok) return joined;
  revalidatePath("/", "layout");
  redirect(WORKSPACE_PAGE);
}

export async function declineInvitationAction(id: string): Promise<Outcome<boolean>> {
  const declined = await outcome(api.declineInvitation(id).then(() => true));
  if (declined.ok) revalidatePath("/", "layout");
  return declined;
}

export async function renameWorkspaceAction(name: string): Promise<Outcome<string>> {
  const renamed = await outcome(api.renameWorkspace(name).then((workspace) => workspace.name));
  if (renamed.ok) revalidatePath("/", "layout");
  return renamed;
}

export async function inviteMemberAction(input: { email: string | null; role: Role }): Promise<Outcome<WorkspaceInvitation>> {
  const invited = await outcome(api.inviteMember(input));
  if (invited.ok) revalidatePath(WORKSPACE_PAGE);
  return invited;
}

export async function revokeInvitationAction(id: string): Promise<Outcome<boolean>> {
  const revoked = await outcome(api.revokeInvitation(id));
  if (revoked.ok) revalidatePath(WORKSPACE_PAGE);
  return revoked;
}

export async function setMemberRoleAction(userId: string, role: Role): Promise<Outcome<WorkspaceRole>> {
  const changed = await outcome(api.setMemberRole(userId, role).then((member) => member.role));
  if (changed.ok) revalidatePath(WORKSPACE_PAGE);
  return changed;
}

/** Sets the most someone may spend in the workspace in a month, as typed. Empty takes it away. */
export async function setMemberLimitAction(userId: string, typed: string): Promise<Outcome> {
  const credits = limitFrom(typed, await api.instance());
  if (credits === undefined) return { ok: false, error: "That isn’t an amount." };
  const changed = await outcome(api.setMemberLimit(userId, credits).then(() => null));
  if (changed.ok) revalidatePath(WORKSPACE_PAGE);
  return changed;
}

export async function removeMemberAction(userId: string): Promise<Outcome<boolean>> {
  const removed = await outcome(api.removeMember(userId));
  if (removed.ok) revalidatePath(WORKSPACE_PAGE);
  return removed;
}

/** Leaves the current workspace and goes back to their own. */
export async function leaveWorkspaceAction(): Promise<Outcome> {
  const left = await outcome(api.leaveWorkspace());
  if (!left.ok) return left;
  revalidatePath("/", "layout");
  redirect("/studio");
}

export async function transferOwnershipAction(userId: string): Promise<Outcome<string>> {
  const moved = await outcome(api.transferWorkspace(userId).then((workspace) => workspace.owner_id));
  if (moved.ok) revalidatePath("/", "layout");
  return moved;
}
