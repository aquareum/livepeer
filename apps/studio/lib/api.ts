import type { CreditPurchase, Embeddings, KeyChange, MemberUsageRow, MemoryDraft, MemoryWindowEntry, PlanAndCredits, Usage, WorkspaceDetail } from "@livepeer/api-client";
import type { Money, Workspace, WorkspaceInvitation, WorkspaceMember } from "@livepeer/api-client/provider";
import type { ReplyToReport } from "@livepeer/user-app";
import type {
  AccountList,
  AgentModel,
  ApiKey,
  AppModel,
  BrowserSession,
  CapabilityRun,
  CatalogueModel,
  Character,
  CharacterCall,
  CharacterInput,
  ChatAvailability,
  ConnectedAgent,
  Conversation,
  ConversationSummary,
  CreatedApiKey,
  CreditBalance,
  DeviceSession,
  Generation,
  GenerationRequest,
  InstanceDescription,
  InstanceOwner,
  LiveDestination,
  LiveDestinationInput,
  LiveHealth,
  LiveLook,
  LiveSession,
  LiveSessionInput,
  Me,
  MediaItem,
  MediaKind,
  Offering,
  OwnApiKeys,
  PersonConfirmed,
  Preferences,
  PrivacyDescription,
  PromptStarter,
  Quote,
  ReportReason,
  RunCost,
  SendMessageInput,
  StudioMedium,
  UploadRequest,
  UploadTicket,
} from "@livepeer/api-client/types";
import { cookies } from "next/headers";
import { cache } from "react";

import { addresses } from "./addresses";
import { reach } from "./env";
import { recent } from "./gateway/recent";
import { tokensAt } from "./session";

/** The instance's public API, for whoever is signed in, or for a guest. Every call Studio makes is here. */

/** The instance refused, in its own words. */
export class Refused extends Error {
  readonly status: number;
  readonly code: string | null;
  constructor(status: number, message: string, code: string | null = null) {
    super(message);
    this.name = "Refused";
    this.status = status;
    this.code = code;
  }
}

/** Whether a refusal means the person has to sign in again. */
export const signedOut = (cause: unknown): boolean => cause instanceof Refused && cause.status === 401;

/** The instance's words, where they were written for the person. Null for a fault, whose words are for whoever fixes it. */
export const wordsFor = (cause: unknown): string | null =>
  cause instanceof Refused && !signedOut(cause) && cause.code !== "engine_error" && (cause.status < 500 || cause.code === "not_available") ? cause.message : null;

/** Someone's access token, or null when nobody is signed in here. */
export const accessToken = async (): Promise<string | null> => tokensAt(await addresses(), await cookies())?.access ?? null;

/** The fields that hold a file's address. The instance gives one of its own without saying which site it is on. */
const ADDRESSES = new Set(["image", "video", "audio", "url", "poster"]);
const wholeAt = (site: string) => (key: string, value: unknown): unknown => (typeof value === "string" && value.startsWith("/") && ADDRESSES.has(key) ? new URL(value, site).toString() : value);

/** Null when something between here and the instance answered for it. */
function parsed(text: string, site: string): { error?: { message: string; code?: string } } | null {
  try {
    return JSON.parse(text, wholeAt(site)) as ReturnType<typeof parsed>;
  } catch {
    return null;
  }
}

/** A development instance on sample data can be looked at as if it were run another way. Which one is the browser's choice, kept in a cookie the instance reads. */
async function asPreviewed(init: RequestInit): Promise<RequestInit> {
  const chosen = process.env.NODE_ENV === "development" ? (await cookies()).get("lp_preview")?.value : undefined;
  return chosen ? { ...init, headers: { ...(init.headers as Record<string, string> | undefined), Cookie: `lp_preview=${encodeURIComponent(chosen)}` } } : init;
}

async function asked<T>(path: string, init: RequestInit): Promise<T> {
  const at = await addresses();
  const response = await reach(at, path, await asPreviewed(init));
  const answer = parsed(await response.text(), at.instance);
  if (response.ok && answer !== null) return answer as T;
  if (!answer?.error) throw new Error(`The instance answered ${response.status}.`);
  throw new Refused(response.status, answer.error.message, answer.error.code ?? null);
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** `guest` is for what anyone may ask. The rest isn't sent without a person. */
async function call<T>(method: Method, path: string, { body, guest = false, workspace = null }: { body?: object; guest?: boolean; /** The one the page was drawn for, on whatever spends: refused if the person has moved to another since. */ workspace?: string | null } = {}): Promise<T> {
  const token = await accessToken();
  if (!token && !guest) throw new Refused(401, "Sign in first.", "signed_out");
  return asked(`/api/v1${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}), ...(workspace ? { "Livepeer-Workspace": workspace } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
  });
}

const read = <T>(path: string): Promise<T> => call<T>("GET", path);
const look = <T>(path: string): Promise<T> => call<T>("GET", path, { guest: true });
const at = (id: string): string => encodeURIComponent(id);
const deleted = async (path: string): Promise<boolean> => (await call<{ deleted: boolean }>("DELETE", path)).deleted;

/** Null for something that isn't there, or isn't this person's. */
async function maybe<T>(work: Promise<T>): Promise<T | null> {
  try {
    return await work;
  } catch (cause) {
    if (cause instanceof Refused && cause.status === 404) return null;
    throw cause;
  }
}

/** Its name, marks and what it serves. The same for everyone, and asked for again after a minute. */
export const instance = cache(async (): Promise<InstanceDescription> => {
  const at = await addresses();
  const ask = () => asked<InstanceDescription>("/api/v1/instance", { next: { revalidate: 60 } });
  // Next.js keeps answers to its own `fetch`, which a gateway somebody chose isn't asked with.
  return at.chosen ? recent(at.instance, ask) : ask();
});
/** Whether the instance runs on sample data, for the label that says so in development. */
export const onSampleData = async (): Promise<boolean> => (await asked<{ mode: string }>("/api/health", { cache: "no-store" })).mode === "mock-only";

// The person and their accounts. What several parts of a page ask is asked once for it.
export const me = cache((): Promise<Me> => read("/me"));
export const accounts = cache((): Promise<AccountList> => read("/accounts"));
export const switchAccount = (accountId: string): Promise<AccountList> => call("POST", "/accounts/current", { body: { account_id: accountId } });
export const acceptInvitation = (id: string): Promise<AccountList> => call("POST", `/invitations/${at(id)}/accept`);
export const declineInvitation = (id: string): Promise<AccountList> => call("POST", `/invitations/${at(id)}/decline`);
export const deleteAccount = (): Promise<boolean> => deleted("/me");
export const preferences = cache((): Promise<Preferences> => read("/preferences"));
export const updatePreferences = (patch: Partial<Preferences>): Promise<Preferences> => call("PATCH", "/preferences", { body: patch });
export const privacy = (): Promise<PrivacyDescription> => look("/privacy");
export const phones = (): Promise<DeviceSession[]> => read("/devices");
export const signOutPhone = (id: string): Promise<boolean> => deleted(`/devices/${at(id)}`);
export const browsers = (): Promise<BrowserSession[]> => read("/browsers");
export const signOutBrowser = (id: string): Promise<boolean> => deleted(`/browsers/${at(id)}`);
export const signOutOtherBrowsers = (): Promise<boolean> => deleted("/browsers");
export const agents = (): Promise<ConnectedAgent[]> => read("/agents");
export const disconnectAgent = (id: string): Promise<boolean> => deleted(`/agents/${at(id)}`);
export const limitAgent = (id: string, month: number | null, day: number | null): Promise<ConnectedAgent> => call("PATCH", `/agents/${at(id)}`, { body: { limit_credits: month, daily_limit_credits: day } });

// API keys. Only Livepeer's own Studio may ask for these.
/** Null where the instance is too old to let Studio have them. */
export const apiKeys = (): Promise<OwnApiKeys | null> => maybe(read<OwnApiKeys>("/keys"));
export const confirmPerson = (code: string, verifier: string): Promise<PersonConfirmed> => call("POST", "/keys/confirm", { body: { code, verifier } });
export const createApiKey = (label: string, change: KeyChange): Promise<CreatedApiKey> => call("POST", "/keys", { body: { label, ...keyBody(change) } });
export const changeApiKey = (id: string, change: KeyChange): Promise<ApiKey> => call("PATCH", `/keys/${at(id)}`, { body: keyBody(change) });
export const replaceApiKey = (id: string, keepOld: boolean): Promise<CreatedApiKey> => call("POST", `/keys/${at(id)}/replace`, { body: { keep_old: keepOld } });
export const revokeApiKey = (id: string): Promise<ApiKey | null> => maybe(call<ApiKey>("POST", `/keys/${at(id)}/revoke`));
/** What is left out of it isn't sent, and stays as it is. */
const keyBody = ({ limitCredits, dailyLimitCredits, expiresAt, models }: KeyChange) => ({ limit_credits: limitCredits, daily_limit_credits: dailyLimitCredits, expires_at: expiresAt, models });

// What it costs, and paying for it.
export const balance = (): Promise<CreditBalance> => read("/balance");
export const plan = (): Promise<PlanAndCredits> => read("/account");
export const usage = (): Promise<Usage> => read("/usage");
export const owners = (): Promise<InstanceOwner[]> => read("/owners");
export const buyPack = (packId: string, operationRef: string): Promise<CreditBalance> => call("POST", "/account/packs", { body: { pack_id: packId, operation_ref: operationRef } });
export const buyCredits = ({ amount, currency }: Money, operationRef: string): Promise<CreditBalance> => call("POST", "/account/credits", { body: { amount, currency, operation_ref: operationRef } });
export const startPurchase = ({ amount, currency }: Money, operationRef: string): Promise<{ id: string; url: string }> =>
  call("POST", "/account/purchases", { body: { amount, currency, return_path: "/studio/settings/plan", operation_ref: operationRef } });
export const purchase = (id: string): Promise<CreditPurchase | null> => maybe(read<CreditPurchase>(`/account/purchases/${at(id)}`));
export const changePlan = (planId: string | null): Promise<PlanAndCredits> => call("PUT", "/account/plan", { body: { plan_id: planId } });

// The workspace the person is working in.
export const workspace = (): Promise<WorkspaceDetail | null> => maybe(read<WorkspaceDetail>("/workspace"));
export const createWorkspace = (name: string): Promise<AccountList> => call("POST", "/workspaces", { body: { name } });
export const renameWorkspace = (name: string): Promise<Workspace> => call("PATCH", "/workspace", { body: { name } });
export const inviteMember = (input: { email: string | null; role: "admin" | "member" }): Promise<WorkspaceInvitation> => call("POST", "/workspace/invitations", { body: { role: input.role, ...(input.email === null ? {} : { email: input.email }) } });
export const revokeInvitation = (id: string): Promise<boolean> => deleted(`/workspace/invitations/${at(id)}`);
export const setMemberLimit = (id: string, credits: number | null): Promise<WorkspaceDetail> => call("PUT", `/workspace/members/${at(id)}/limit`, { body: { credits } });
export const setMemberRole = (id: string, role: "admin" | "member"): Promise<WorkspaceMember> => call("PATCH", `/workspace/members/${at(id)}`, { body: { role } });
export const removeMember = (id: string): Promise<boolean> => deleted(`/workspace/members/${at(id)}`);
export const transferWorkspace = (userId: string): Promise<Workspace> => call("POST", "/workspace/transfer", { body: { user_id: userId } });
export const leaveWorkspace = (): Promise<AccountList> => call("POST", "/workspace/leave");
export const memberUsage = (): Promise<MemberUsageRow[]> => read("/workspace/usage");

// What is on offer.
export const starters = (): Promise<PromptStarter[]> => look("/starters");
export const offerings = (place?: "chat" | "create" | "live" | "library"): Promise<Offering[]> => look(`/offerings${place ? `?place=${place}` : ""}`);
export const models = (): Promise<AppModel[]> => look("/offerings/models");
/** Everything on offer, with its price and how it is run. Null where the instance is too old to say. */
export const catalogue = cache((): Promise<CatalogueModel[] | null> => maybe(look<CatalogueModel[]>("/offerings/catalogue")));
export const agentModels = (): Promise<AgentModel[]> => look("/agent-models");
export const chatAvailability = (): Promise<ChatAvailability> => look("/agent-models/availability");
export const mediums = (): Promise<StudioMedium[]> => look("/studio");

// Making something.
export const createGeneration = (request: GenerationRequest, workspace: string | null): Promise<Generation> => call("POST", "/generations", { body: request, workspace });
export const generation = (id: string): Promise<Generation | null> => maybe(read<Generation>(`/generations/${at(id)}`));
export const generations = (): Promise<Generation[]> => read("/generations");
export const openGenerations = (): Promise<Generation[]> => read("/generations?open=true");
export const cancelGeneration = (id: string): Promise<Generation | null> => maybe(call<Generation>("POST", `/generations/${at(id)}/cancel`));
export const quote = ({ kind, app, duration_seconds, resolution, source }: GenerationRequest): Promise<Quote> =>
  look(`/generations/quote?${new URLSearchParams({ kind, app, ...(duration_seconds === null ? {} : { duration_seconds: String(duration_seconds) }), ...(resolution === null ? {} : { resolution }), ...(source ? { source } : {}) })}`);

// Running a model as the playground does.
export const runCapability = (app: string, request: unknown, workspace: string | null): Promise<CapabilityRun> => call("POST", "/run", { body: { app, request }, workspace });
export const runCost = (jobId: string): Promise<RunCost | null> => maybe(read<RunCost>(`/run/${at(jobId)}/cost`));

// Chat.
const message = ({ app, ...input }: SendMessageInput) => ({ ...input, ...(app === null ? {} : { app }) });
export const conversations = (): Promise<ConversationSummary[]> => read("/conversations");
export const conversation = cache((id: string): Promise<Conversation | null> => maybe(read<Conversation>(`/conversations/${at(id)}`)));
export const createConversation = (input: SendMessageInput, workspace: string | null): Promise<Conversation> => call("POST", "/conversations", { body: message(input), workspace });
export const sendMessage = (id: string, input: SendMessageInput, workspace: string | null): Promise<Conversation | null> => maybe(call<Conversation>("POST", `/conversations/${at(id)}/messages`, { body: message(input), workspace }));
export const extractMemories = (input: { messages: MemoryWindowEntry[]; known: string[] }): Promise<MemoryDraft[]> => call("POST", "/memories/extract", { body: input });
export const embedTexts = (texts: string[]): Promise<Embeddings> => call("POST", "/embeddings", { body: { texts } });

// The library.
export const library = ({ query = "", kind }: { query?: string; kind?: MediaKind } = {}): Promise<MediaItem[]> => {
  const search = new URLSearchParams({ ...(query.trim() ? { query } : {}), ...(kind ? { kind } : {}) });
  return read(`/library${search.size > 0 ? `?${search}` : ""}`);
};
export const remove = (id: string): Promise<boolean> => deleted(`/library/${at(id)}`);
/** Null for something that isn't theirs to share. */
export const share = (id: string, shared: boolean): Promise<MediaItem | null> => maybe(call<MediaItem>("PATCH", `/library/${at(id)}`, { body: { shared } }));
export const report = (id: string, reason: ReportReason, note: string | null): Promise<unknown> => call("POST", `/library/${at(id)}/report`, { body: { reason, ...(note ? { note } : {}) } });
export const reportReply = ({ conversationId, messageId, text, asked }: ReplyToReport, reason: ReportReason, note: string | null): Promise<unknown> =>
  call("POST", `/conversations/${at(conversationId)}/messages/${at(messageId)}/report`, { body: { reason, text, ...(asked ? { asked } : {}), ...(note ? { note } : {}) } });
export const requestUpload = (request: UploadRequest): Promise<UploadTicket> => call("POST", "/uploads", { body: request });
export const completeUpload = (id: string): Promise<MediaItem | null> => maybe(call<MediaItem>("POST", `/uploads/${at(id)}/complete`));

// Characters.
export const characters = (scope?: "mine" | "public"): Promise<Character[]> => look(`/characters${scope ? `?scope=${scope}` : ""}`);
export const character = cache((slug: string): Promise<Character | null> => maybe(look<Character>(`/characters/${at(slug)}`)));
export const createCharacter = (input: CharacterInput): Promise<Character> => call("POST", "/characters", { body: input });
export const updateCharacter = (slug: string, change: Partial<CharacterInput>): Promise<Character> => call("PATCH", `/characters/${at(slug)}`, { body: change });
export const deleteCharacter = (slug: string): Promise<boolean> => deleted(`/characters/${at(slug)}`);
export const reportCharacter = (slug: string, reason: ReportReason, note: string | null): Promise<unknown> => call("POST", `/characters/${at(slug)}/report`, { body: { reason, ...(note ? { note } : {}) } });
export const blockCharacter = (slug: string): Promise<unknown> => call("POST", `/characters/${at(slug)}/block`);
export const startCall = (slug: string, mode: CharacterCall["mode"], workspace: string | null): Promise<CharacterCall> => call("POST", `/characters/${at(slug)}/calls`, { body: { mode }, workspace });
export const endCall = (id: string): Promise<CharacterCall | null> => maybe(call<CharacterCall>("DELETE", `/calls/${at(id)}`));

// Live.
export const looks = (): Promise<LiveLook[]> => read("/live/looks");
export const saveLook = (input: { name: string; prompt: string }): Promise<LiveLook> => call("POST", "/live/looks", { body: input });
export const destinations = (): Promise<LiveDestination[]> => read("/live/destinations");
export const addDestination = (input: LiveDestinationInput): Promise<LiveDestination> => call("POST", "/live/destinations", { body: input });
export const removeDestination = (id: string): Promise<boolean> => deleted(`/live/destinations/${at(id)}`);
export const openSession = (input: LiveSessionInput, workspace: string | null): Promise<LiveSession> => call("POST", "/sessions", { body: input, workspace });
export const updateSession = (id: string, prompt: string): Promise<LiveSession | null> => maybe(call<LiveSession>("PATCH", `/sessions/${at(id)}`, { body: { prompt } }));
export const closeSession = (id: string): Promise<LiveSession | null> => maybe(call<LiveSession>("DELETE", `/sessions/${at(id)}`));
export const sessionHealth = (id: string): Promise<LiveHealth | null> => maybe(read<LiveHealth>(`/sessions/${at(id)}/health`));
