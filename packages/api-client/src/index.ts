import { DESK_MAX_TOKENS, LOOKS_MAX, changeFromWords, deskMessages, lookFromWords, parseDeskRoute, unseenFromWords, type Desk, type DeskChange, type DeskFinding, type DeskLookup, type DeskRoute, type Looked } from "./agent/desk";
import { parseRoute, routingMessages, ROUTE_MAX_TOKENS, type RouteOptions } from "./agent/route";
import { isMockOnly, resolveSource, type ApiFunctionName } from "./data-sources";
import { agentModelsFrom, hasLanguageModel, isLanguageApp } from "./runner-model";
import { chatLive, listOfferingsLive, networkOfferingsLive, readAllowance, shownOfferingsLive, type ChatRequest, type EngineConfig } from "./live/engine";
import { EXTRACT_MAX_TOKENS, extractionMessages, memoriesFrom, packVector, parseDrafts } from "./memory";
import { embedStoredTexts, extractStoredMemories } from "./mock/memory";
import { listOwnJobs, ownJob, readOwnUsage } from "./live/own-jobs";
import { readRunCostById, runCapabilityLive } from "./live/run-capability";
import { mockJobDetail, mockJobs } from "./operator/mock";
import { mockCustomerJobs, mockSharedKeys } from "./mock/shared-keys";
import { sampleCost } from "./mock/offerings";
import { isSharedAccount } from "./shared-account";
import { startedFor, type CustomerCosts, type CustomerJobStore } from "./customer-jobs";
import { changeStoredKey, createStoredKey, listStoredKeys, replaceStoredKey, revokeStoredKey, runStoredCapability, storedKeyRules, storedPreferences, verifyStoredKey } from "./mock/account";
import { allowedPictures, pictureUrl, type CharacterPictures, type Characters } from "./characters";
import { createStoredCharacter, deleteStoredCharacter, dropStoredCharacterPicture, listStoredCharacters, readStoredCharacter, updateStoredCharacter, type CharacterFilter } from "./mock/characters";
import {
  createStoredConversation,
  deleteStoredConversation,
  listStoredConversations,
  readStoredConversation,
  settleStoredChange,
  sendStoredMessage,
} from "./mock/conversations";
import { memoryStorage } from "@livepeer/storage/memory";

import { UploadRefused, createMediaStore, memoryUploadRecords, type MediaStore, type StoredMedia } from "./media";
import { InputRefused, resolveInputs } from "./generation-inputs";
import { clipProblem, type Clip } from "./clip";
import { addGenerationToLibrary, addMediaToLibrary, deleteStoredMedia, listStoredMedia, matchesMedia, seenBy, setShared, type MediaFilter } from "./mock/library";
import { WORKSPACE_KEY, shared } from "./mock/shared";
import {
  addStoredDestination,
  analyseStoredVideo,
  endStoredCall,
  listStoredDestinations,
  listStoredLooks,
  readStoredSessionHealth,
  removeStoredDestination,
  saveStoredLook,
  startStoredCall,
  startStoredSession,
  stopStoredSession,
  updateStoredSessionPrompt,
} from "./mock/live";
import { MOCK_AGENT_MODELS } from "./mock/agent-models";
import { listedOnce } from "./generation/sizes";
import { MOCK_OFFERINGS } from "./mock/offerings";
import { MOCK_SHOWCASE, MOCK_STARTERS } from "./mock/showcase";
import { deskFromWords } from "./mock/desk";
import { memoryConversations, step, type AgentOptions, type AgentThought, type ConversationScope, type ConversationStore, type JobApps, type ScriptedStep, type Think } from "./mock/conversations";
import { clipRulesFor, isSessionApp, sessionAppsServing, takenBy } from "@livepeer/config/session-apps";
import type { Owner } from "./mock/shared";
import { cancelStoredGeneration, createStoredGeneration, generationOwner, generationSeconds, latency, listStoredGenerations, madeJobs, noteCapabilityRun, quoteCredits, readStoredGeneration, sizedAs } from "./mock/store";
import { createLiveGenerations, type LiveGenerations } from "./generation/live";
import { mustBeSameRequest, referencedId } from "./generation/reference";
import type { AppProfile } from "./generation/profiles";
import { GenerationRefused, NO_BUDGET, NO_CHAT, NotAvailable, OPEN_GENERATIONS_LIMIT, updatingNow, type NewWork } from "./generation/refusals";
import { keyMayRun, type ApiKeys, type KeyChange } from "./api-keys";
import type { KeyRules } from "./key-rules";
import type { KeptPreferences } from "./preferences";
import type { GenerationStore } from "./generation/store";
import type { GenerationInput } from "./types";
import { memberLimit, memberLimits, type MemberLimit } from "./workspace-limits";
import { monthStart, startedIn, type Counted, type WorkspaceJobStore } from "./workspace-jobs";
import { createMockProvider } from "./provider/mock";
import {
  balanceInCredits,
  amountWords,
  creditsFor,
  dollarWords,
  retailRate,
  topUpCredits,
  wholesaleOf,
  CardPaymentsError,
  USUAL_PRICING,
  UnsupportedByProvider,
  type CardPayment,
  type CreditPack,
  type MarkupRule,
  type MemberUsage,
  type Money,
  type PaymentProvider,
  type Plan,
  type ProviderFeatures,
  type UsageEntry,
  type UsageSummary,
  type Workspace,
  type WorkspaceInvitation,
  type WorkspaceMember,
  type WorkspaceRole,
} from "./provider/types";
import { LOW_SHARE, NotAllowed, can, canChangeRole, canLeave, canRemoveMember, seesBalance, type AccountAction } from "./workspaces";
import type {
  AccountSummary,
  AgentModel,
  ApiKey,
  AppModel,
  OwnJob,
  CapabilityRun,
  RunCost,
  Character,
  CharacterCall,
  CharacterInput,
  Conversation,
  ConversationSummary,
  ChangeOffer,
  CreatedApiKey,
  CreditBalance,
  DataSource,
  Embeddings,
  Generation,
  GenerationFilter,
  Quote,
  GenerationRequest,
  LiveDestination,
  LiveDestinationInput,
  LiveHealth,
  LiveLook,
  LiveSession,
  LiveSessionInput,
  MediaItem,
  MemoryDraft,
  MemoryWindowEntry,
  Offering,
  Preferences,
  PromptStarter,
  SendMessageInput,
  ShowcaseItem,
  UploadRequest,
  UploadTicket,
  VerifiedApiKey,
  VideoAnalysis,
} from "./types";

/** The one key a mock-only instance accepts without it having been created. Never valid on a real instance. */
export const MOCK_ONLY_DEMO_KEY = "lpk_mock_only_demo_key";

export * from "./types";
export * from "./provider";
export { DATA_SOURCES, isMockOnly, resolveSource, type ApiFunctionName } from "./data-sources";
export { recent } from "./recent";
export { type Desk, type DeskChange, type DeskFinding, type DeskLookup } from "./agent/desk";
export { EngineError, type EngineConfig } from "./live/engine";
export { quoteCredits } from "./mock/store";
export { deleteStoredMedia, listStoredMedia } from "./mock/library";
export { agentModelsFrom, appModel, hasLanguageModel, runnerModel } from "./runner-model";
export { EXTRACT_MAX_TOKENS, MEMORY_LIMITS, MemoryLimited, MemoryRefused, extractionMessages, isPrivate, keywordsOf, likeness, memoriesFrom, memoryWindow, packVector, parseDrafts, textsToEmbed, unpackVector } from "./memory";
export { csvRows, csvStart, type CsvCell, type CsvColumn } from "./csv";
export { JOBS_PAGE_MAX, jobPages } from "./job-pages";
export { clockIn, dateIn, hereZone, isTimeZone, lastDays, momentIn, stepsOf } from "./calendar";
export * from "./operator";
export { CLEARINGHOUSE_FEES_ETH, CLEARINGHOUSE_RESERVE_ETH, ethOf, largestJobUsd, readClearinghouseFunds, readClearinghouseWallet, readEthPrice, type ArbitrumRpc, type ClearinghouseWallet } from "./operator/clearinghouse";
export { LEAST_BUY_USD, MOST_BUY_USD, buyerContact, mockEthSeller, type BuyerChecks, type BuyerContact, type EthQuote, type EthSeller } from "./operator/eth-seller";
export { memoryConversations, type ConversationOwner, type ConversationRecord, type ConversationStore } from "./mock/conversations";
export { DirectoryRefused, keycloakDirectory, keycloakRealm, keycloakSearch, type PeopleDirectory, type Person } from "./identity/keycloak";
export { DEFAULT_PREFERENCES, PREFERENCE_ASPECTS, PREFERENCE_DURATIONS, PreferenceRefused, createPreferences, memoryPreferenceStore, preferencesFrom, preferencesPatch, type KeptPreferences, type PreferenceStore, type StoredPreferences } from "./preferences";
export {
  INVITATION_DAYS,
  INVITE_PATH,
  MAX_INVITATION_DAYS,
  MAX_INVITATION_LABEL,
  MAX_INVITATION_USES,
  PERSON_INVITATION_PREFIX,
  PersonInvitationRefused,
  createPersonInvitations,
  invitePath,
  memoryPersonInvitationStore,
  personInvitationIn,
  type NewPersonInvitationInput,
  type PersonInvitationJoinRecord,
  type PersonInvitationRecord,
  type PersonInvitationRefusal,
  type PersonInvitationStore,
  type PersonInvitationView,
  type PersonInvitations,
  type PersonInvitationsOptions,
  type Redeemed,
} from "./person-invitations";
export * from "./spending";
export { NO_KEY_RULES, readKeyRules, type KeyRules, type KeyRulesStore, type SavedKeyRules } from "./key-rules";
export { noteStoredFirstCall, storedKeySpending } from "./mock/account";
export { mockSharedKeys } from "./mock/shared-keys";
export { API_KEY_PREFIX, ApiKeyRefused, KEY_OVERLAP_MS, MAX_REFUSED_WORDS, isNew, keyMayRun, tellsMore, type BoundsChange, type KeyBounds, type KeyChange, MAX_ACTIVE_API_KEYS, MAX_API_KEY_LABEL, createApiKeys, memoryApiKeyStore, type ApiKeyRecord, type ApiKeyRefusal, type ApiKeyStore, type ApiKeys, type ApiKeysOptions, type PersonApiKey, CONSOLE_CHAT_ACCOUNT, type SharedApiKey } from "./api-keys";
export { CUSTOMER_ID, SHARED_ACCOUNT_PREFIX, isMadeWorkspace, isSharedAccount } from "./shared-account";
export { createBuilderAccess, memoryBuilderKeys, type BuilderAccess, type BuilderAccessProblem, type BuilderAccessResult, type BuilderKeyStore, type KeptBuilderKey, type NewAccounts } from "./builder-access";
export * from "./workspaces";
export type { CharacterFilter } from "./mock/characters";
export { CHARACTER_LIMITS, CharacterRefused, MAX_CHARACTERS, MAX_PICTURES, allowedPictures, castPrompt, createCharacters, lookOf, memoryCharacterStore, pictureUrl, picturesOver, type CharacterChange, type CharacterPictures, type PictureFile, type CharacterRecord, type CharacterRefusal, type CharacterStore, type Characters, type CharactersOptions } from "./characters";
export type { MediaFilter } from "./mock/library";
export { clipProblem, measureClip, shapeOf, type Clip } from "./clip";
export { APP_INPUTS, InputRefused, madeFrom, resolveInputs, stillFrom } from "./generation-inputs";
export { createLiveGenerations, type LiveGenerations } from "./generation/live";
export { appProfile, runnerProfile, type AppProfile } from "./generation/profiles";
export { SESSION_MODELS, knownProfile, sessionAppProfile, sessionSettings, type ModelSettings } from "./generation/session";
export { followAwaited, sendNotices, NOTICE_RETRY_AFTER_MS, type FollowAwaitedOptions, type SendNoticesOptions } from "./generation/notices";
export { memoryCustomerJobs, runCustomerCostRound, settledCost, startedFor, type CustomerCost, type CustomerCosts, type CustomerJob, type CustomerJobStore } from "./customer-jobs";
export { memberLimits, type MemberLimit, type MemberLimits } from "./workspace-limits";
export { jobEntry, memoryWorkspaceJobs, monthStart, startedIn, type Counted, type JobReserved, type MemberSpend, type WorkspaceJob, type WorkspaceJobStore } from "./workspace-jobs";
export { createKeyNotices, memoryKeyNoticeStore, noticeAddress, type GenerationNotice, type KeyNoticeAddress, type KeyNoticeStore, type KeyNotices, type KeyNoticesState, type NoticeResult, type SendNotice } from "./key-notices";
export { GIVE_BACKS_A_DAY, feeAmount, runGenerationRound, type GenerationRound, type GenerationRoundOptions } from "./generation/round";
export { driveUnasked, startTheLine, type LineOptions } from "./generation/line";
export { GenerationRefused, NotAvailable, OPEN_GENERATIONS_LIMIT, type NewWork } from "./generation/refusals";
export { TYPICAL_OF, memoryGenerations, middle, payerOf, type GenerationAccount, type GenerationChange, type GenerationRecord, type GenerationStore } from "./generation/store";
export { READ_SECONDS, UPLOAD_RULES, UploadRefused, createMediaStore, memoryUploadRecords, type MadeMedia, type MediaAccount, type MediaStore, type StoredMedia, type UploadRecord, type UploadRecords } from "./media";

/** A result plus where it came from, so dev mode can label each screen live or mocked. */
export interface Sourced<T> {
  data: T;
  source: DataSource;
}

/** The signed-in user's plan, what they could change to, and what the provider supports. */
export interface PlanAndCredits {
  plan: Plan | null;
  plans: Plan[];
  packs: CreditPack[];
  /** Top-ups of the user's own amount, or null when the provider can't take them or the operator turned them off. */
  top_up: { min: Money; max: Money; credits_per_usd: number } | null;
  /** Set where credits are paid for by card on Stripe's page, with `startPurchase`. `test` is Stripe's test mode, where nobody is charged. */
  by_card?: { test: boolean } | null;
  provider: { id: string; name: string; features: ProviderFeatures };
}

/** Where to pay for a purchase of credits: a page of Stripe's. */
export interface PurchasePage {
  id: string;
  url: string;
}

/** A purchase of credits by card. `adding` is paid and on its way. `needs_person` is paid, and whoever runs the instance has to look at it. */
export interface CreditPurchase {
  id: string;
  state: CardPayment["state"];
  amount: Money;
  credits: number;
}

/** What a user has spent: totals by capability, and their recent jobs. */
export interface Usage {
  summary: UsageSummary;
  entries: UsageEntry[];
}

/** Where the person can work, where they are working now, and the invitations waiting for them. */
export interface Accounts {
  /** The id of the account every other call acts in. */
  current: string;
  /** Personal first, then workspaces by name. */
  accounts: AccountSummary[];
  invitations: WorkspaceInvitation[];
  /** Whether the provider has workspaces at all. When false everyone has one account and nothing to switch to. */
  workspaces_supported: boolean;
}

/** A member with what they used. The figures are null for other people when the reader may see only their own. */
export interface WorkspaceMemberRow extends WorkspaceMember {
  credits: number | null;
  jobs: number | null;
  last_used_at: string | null;
  /** The most they may spend in a calendar month, and what they have spent of it, in credits. Null: no limit, or someone else's that the reader isn't told of. */
  limit: MemberLimit | null;
}

/** The workspace the person is working in, as their role lets them see it. */
export interface WorkspaceDetail {
  workspace: Workspace;
  role: WorkspaceRole;
  /** The reader's own user id, so a screen can mark "you". */
  viewer_id: string;
  members: WorkspaceMemberRow[];
  /** Invitations waiting for an answer. Empty for someone who can't manage members. */
  invitations: WorkspaceInvitation[];
}

/** One line of a workspace's usage by who caused it: a member, someone who has left, or an API key. */
export interface MemberUsageRow {
  kind: "member" | "former_member" | "key";
  id: string;
  /** The person's name, or the key's label. */
  name: string;
  role: WorkspaceRole | null;
  credits: number;
  jobs: number;
  last_used_at: string | null;
}

export interface ApiClient {
  /** The accounts the person can work in and the invitations waiting for them. */
  listAccounts(): Promise<Sourced<Accounts>>;
  createWorkspace(name: string): Promise<Sourced<Workspace>>;
  /** The current workspace, its members and invitations. Null where there are no workspaces. */
  getWorkspace(): Promise<Sourced<WorkspaceDetail | null>>;
  renameWorkspace(name: string): Promise<Sourced<Workspace>>;
  /** Invites by email. Inviting an address already waiting renews its invitation. */
  inviteMember(input: { email: string | null; role: Exclude<WorkspaceRole, "owner"> }): Promise<Sourced<WorkspaceInvitation>>;
  revokeInvitation(invitationId: string): Promise<Sourced<boolean>>;
  /** What an invitation link is for. Null when the link is not a real one. */
  getInvitation(token: string): Promise<Sourced<WorkspaceInvitation | null>>;
  acceptInvitation(token: string): Promise<Sourced<Workspace>>;
  declineInvitation(token: string): Promise<Sourced<boolean>>;
  setMemberRole(userId: string, role: Exclude<WorkspaceRole, "owner">): Promise<Sourced<WorkspaceMember>>;
  /** The most someone may spend in a calendar month, in credits. Null takes it away. The owner has none. */
  setMemberLimit(userId: string, credits: number | null): Promise<Sourced<MemberLimit | null>>;
  removeMember(userId: string): Promise<Sourced<boolean>>;
  leaveWorkspace(): Promise<Sourced<boolean>>;
  transferOwnership(toUserId: string): Promise<Sourced<Workspace>>;
  /** The current workspace's usage by member and by API key. Owners and admins only. */
  getMemberUsage(): Promise<Sourced<MemberUsageRow[]>>;

  listOfferings(): Promise<Sourced<Offering[]>>;
  /** The language models the agent can run on, for the model menu on Home and in chat. */
  listAgentModels(): Promise<Sourced<AgentModel[]>>;
  /** `customer` is who it is for, from a shared key: the app's own id for them. */
  runCapability(app: string, request: unknown, customer?: string): Promise<Sourced<CapabilityRun>>;
  /** What a run cost, asked again until it is final. Null when the person has no such job. */
  getRunCost(jobId: string): Promise<Sourced<RunCost | null>>;
  listShowcase(): Promise<Sourced<ShowcaseItem[]>>;
  listPromptStarters(): Promise<Sourced<PromptStarter[]>>;

  /**
   * Starts a generation. `operationRef` names this one request (`isOperationRef`): the same account sending it
   * again gets the generation it started, with nothing new started or charged, and a different request under it
   * is refused with `operation_ref_conflict`. Without one, every call starts another.
   */
  createGeneration(request: GenerationRequest, operationRef?: string): Promise<Sourced<Generation>>;
  getGeneration(id: string): Promise<Sourced<Generation | null>>;
  /** The account's generations, newest first. `open` leaves only those still waiting or being made. */
  listGenerations(filter?: GenerationFilter): Promise<Sourced<Generation[]>>;
  /**
   * Cancels a generation that is still waiting, which costs nothing. One a runner already has can't be
   * stopped: `GenerationRefused`, `already_started`. Null when there is no such generation.
   */
  cancelGeneration(id: string): Promise<Sourced<Generation | null>>;
  /** What one result of a draft would cost, and whether the account can pay for it now. */
  quoteGeneration(request: GenerationRequest): Promise<Sourced<Quote>>;

  listConversations(): Promise<Sourced<ConversationSummary[]>>;
  getConversation(id: string): Promise<Sourced<Conversation | null>>;
  createConversation(input: SendMessageInput): Promise<Sourced<Conversation>>;
  sendMessage(conversationId: string, input: SendMessageInput): Promise<Sourced<Conversation | null>>;
  deleteConversation(id: string): Promise<Sourced<boolean>>;
  /**
   * Notes what became of a change the console's chat offered. It changes nothing on the instance. Null when it was
   * answered already, waited too long, or isn't the person's.
   */
  settleChange(conversationId: string, messageId: string, to: ChangeOffer["state"]): Promise<Sourced<ChangeOffer | null>>;
  /**
   * Writes memories from the end of a conversation, for the person's device to keep (`docs/memory.md`). `known`
   * is what the device already keeps that is near it, so nothing is written twice. Nothing is stored here.
   */
  extractMemories(input: { messages: MemoryWindowEntry[]; known?: string[] }): Promise<Sourced<MemoryDraft[]>>;
  /**
   * Vectors for some texts, made by the instance's own model, for a device to keep beside its memories and to
   * search them by. With no texts it answers only with the model that would make them. `model` is null when
   * the instance has none.
   */
  embedTexts(texts: string[]): Promise<Sourced<Embeddings>>;

  listMedia(filter?: MediaFilter): Promise<Sourced<MediaItem[]>>;
  deleteMedia(id: string): Promise<Sourced<boolean>>;
  /** Shows something the person made to everyone in their workspace, or takes it back. Null for anything that isn't theirs. */
  shareMedia(id: string, shared: boolean): Promise<Sourced<MediaItem | null>>;
  /** Checks a file from the device before it is sent, and answers with where to send it: an address on storage, not on the app. */
  requestUpload(request: UploadRequest): Promise<Sourced<UploadTicket>>;
  /** Confirms the file a ticket was given for arrived, and adds it to the library. Null when the ticket isn't good. Safe to repeat. */
  completeUpload(id: string): Promise<Sourced<MediaItem | null>>;
  /** A short-lived address an uploaded file can be read from. Null when there is no such file. */
  getMediaUrl(id: string): Promise<Sourced<string | null>>;

  listCharacters(filter?: CharacterFilter): Promise<Sourced<Character[]>>;
  getCharacter(slug: string): Promise<Sourced<Character | null>>;
  createCharacter(input: CharacterInput): Promise<Sourced<Character>>;
  /** Changes one of the person's own characters. Null when it isn't theirs. Its slug never changes. */
  updateCharacter(slug: string, change: Partial<CharacterInput>): Promise<Sourced<Character | null>>;
  /** Deletes one of the person's own characters. What was made with it stays in the library. */
  deleteCharacter(slug: string): Promise<Sourced<boolean>>;

  getCreditBalance(): Promise<Sourced<CreditBalance>>;
  getAccount(): Promise<Sourced<PlanAndCredits>>;
  /** `operationRef` names this one purchase (`isOperationRef`): a repeat with the same one adds nothing more. */
  buyCreditPack(packId: string, operationRef: string): Promise<Sourced<CreditBalance>>;
  /** A one-off top-up of an amount the user chooses, within the operator's limits. Added once per `operationRef`. */
  buyCredits(amount: Money, operationRef: string): Promise<Sourced<CreditBalance>>;
  /**
   * Opens a page of Stripe's to buy credits on, where `getAccount` says `by_card`. The person comes back to `returnPath`, a page of this
   * instance, with `card_payment` and the purchase's id in it. A repeat with the same `operationRef` gives the same page.
   */
  startPurchase(input: { amount: Money; returnPath: string; operationRef: string }): Promise<Sourced<PurchasePage>>;
  /** The person's own purchase, or null. Reading one that is paid also adds its credits, if that hasn't happened yet. */
  getPurchase(id: string): Promise<Sourced<CreditPurchase | null>>;
  changePlan(planId: string | null): Promise<Sourced<Plan | null>>;
  getUsage(): Promise<Sourced<Usage>>;
  /** What each customer of the shared key's app cost, of jobs made from one moment and before another. */
  getCustomerCosts(between: { from: Date; until: Date }): Promise<Sourced<CustomerCosts>>;
  /** Takes a customer's id off everything kept for the shared key. What it cost stays, under no customer. Answers with how many jobs. */
  forgetCustomer(customer: string): Promise<Sourced<number>>;
  /** The person's own jobs, newest first, with what each one cost. With `before`, those asked for before that moment. */
  listJobs(limit?: number, before?: string): Promise<Sourced<OwnJob[]>>;

  listApiKeys(): Promise<Sourced<ApiKey[]>>;
  /** What the owners of the instance hold everyone's own keys to. A key is always answered as those leave it. */
  getKeyRules(): Promise<Sourced<KeyRules>>;
  /** With no limits given, it may spend as much as its account has. */
  createApiKey(label: string, limits?: KeyChange): Promise<Sourced<CreatedApiKey>>;
  /** The most one of the account's own keys may spend in a month and in a day. */
  changeApiKey(id: string, change: KeyChange): Promise<Sourced<ApiKey | null>>;
  /** A new key in the place of one, with its name, limits and history. With `keepOld` the old one works for another day. Null when it isn't theirs. */
  replaceApiKey(id: string, keepOld: boolean): Promise<Sourced<CreatedApiKey | null>>;
  revokeApiKey(id: string): Promise<Sourced<ApiKey | null>>;
  /** Checks a bearer token presented to the instance API. */
  verifyApiKey(secret: string): Promise<Sourced<VerifiedApiKey | null>>;

  getPreferences(): Promise<Sourced<Preferences>>;
  /** Deletes the signed-in user's account with the identity provider, on their own request. */
  deleteAccount(): Promise<Sourced<boolean>>;
  updatePreferences(patch: Partial<Preferences>): Promise<Sourced<Preferences>>;

  analyseVideo(input: { source: string; question: string }): Promise<Sourced<VideoAnalysis>>;

  listLiveLooks(): Promise<Sourced<LiveLook[]>>;
  saveLiveLook(input: { name: string; prompt: string }): Promise<Sourced<LiveLook>>;
  listLiveDestinations(): Promise<Sourced<LiveDestination[]>>;
  addLiveDestination(input: LiveDestinationInput): Promise<Sourced<LiveDestination>>;
  removeLiveDestination(id: string): Promise<Sourced<boolean>>;
  startLiveSession(input: LiveSessionInput): Promise<Sourced<LiveSession>>;
  updateLiveSession(id: string, prompt: string): Promise<Sourced<LiveSession | null>>;
  stopLiveSession(id: string): Promise<Sourced<LiveSession | null>>;
  getLiveHealth(id: string): Promise<Sourced<LiveHealth | null>>;

  startCall(characterSlug: string, mode: CharacterCall["mode"]): Promise<Sourced<CharacterCall>>;
  endCall(id: string): Promise<Sourced<CharacterCall | null>>;

}

export interface ApiClientOptions {
  engine?: EngineConfig;
  /**
   * The signed-in user's engine key (lpk_…), for the calls that spend: the agent's language model today.
   * Server-side only. Without it nothing paid is sent and the agent is the mock one.
   */
  builderKey?: string;
  /** Keeps the host alive for work that finishes after a call has answered: the agent's decision, and a new session moved on by the server. */
  background?: (work: Promise<void>) => void;
  /** The instance's address as the internet reaches it, for handing a model a file the instance serves. Null when it isn't known. */
  origin?: () => Promise<string | null>;
  /** Where conversations are kept. The instance passes its database; without one they are kept in memory. */
  conversations?: ConversationStore;
  /**
   * Whether conversations are kept until deleted. When they aren't, a conversation is kept only for an hour
   * after its last message, and the person's device keeps the rest. The instance always passes true.
   */
  keepConversations?: boolean;
  /**
   * Names the models behind apps, from their runners. Runner descriptions need a credential the
   * user's client doesn't hold, so the server supplies this; without it, apps are named from
   * their names alone.
   */
  describeApps?: (apps: string[], current?: boolean) => Promise<AppModel[]>;
  /**
   * The instance's own model for turning text into vectors (`docs/memory.md`, section 6a), or null when it has
   * none. Without it no vectors are made, and a device finds its memories by keyword.
   */
  embedder?: () => Promise<Embedder | null>;
  /**
   * Makes this the client of the console's chat (`docs/console-chat.md`): its conversations are the console's, and
   * the agent may look things up and pays for its answers with the instance's own key. What it makes is still paid
   * for by the person. Only for someone who runs the instance: the caller must have checked.
   */
  desk?: Desk;
  /** Where generations are kept. The instance passes its database; without it nothing real is made. */
  generations?: GenerationStore;
  /** How an app's runners are spoken to, from their descriptions, which the user's own key can't read. */
  describeProfile?: (app: string) => Promise<AppProfile | null>;
  env?: Record<string, string | undefined>;
  /** Who the calls are made for. */
  user?: { id: string; name: string };
  /**
   * The workspace the person is working in, or null where there are no workspaces. It decides whose credit,
   * plan, usage and keys the calls act on. The person's role in it is read from the provider on each call.
   */
  workspaceId?: string | null;
  /**
   * Takes the person out of one of the company's own workspaces: the first with their place on the Team, which is who is
   * in it, and another on its own. The client changes nobody's place in them. Without this, leaving it is refused.
   */
  leaveCompany?: (workspaceId: string) => Promise<void>;
  /** Who in a workspace started each of its jobs, and what each may spend, kept by the instance. Left out where there are no workspaces for real. */
  workspaceJobs?: WorkspaceJobStore;
  /**
   * The caller is an API key, not a person. A workspace's key spends its credit and does nothing else, so it
   * is held to what a member may do without being looked up as one.
   */
  viaApiKey?: boolean;
  /**
   * Where the instance keeps the API keys people make (`docs/api-keys.md`). With it the four key functions
   * are live. Without it, and always in mock-only mode, they are the mock's.
   */
  apiKeys?: ApiKeys;
  /** Whether the person is suspended right now, asked when they make a key: one made then waits with the rest. */
  apiKeysHeld?: () => Promise<boolean>;
  /** The API key the caller is, when it is one. Kept on each generation it starts. */
  apiKeyId?: string | null;
  /** Where the instance keeps who a shared key's jobs were for (`docs/customer-costs.md`). The mock's in mock-only mode. */
  customerJobs?: CustomerJobStore;
  /** The only models the caller's key may run. Null, or left out: every model on offer. */
  keyModels?: ReadonlyArray<string> | null;
  /** How many generations the account may have waiting or being made at once. `OPEN_GENERATIONS_LIMIT` when left out. */
  openLimit?: number;
  /** Whether new work may start, waits in line or is refused, while an update goes in. `open` when left out. */
  newWork?: (() => Promise<NewWork>) | undefined;
  /** Whether the app behind the key wants to be told when a generation ends. */
  noticeWanted?: () => Promise<boolean>;
  /**
   * Where the instance keeps the characters people make (`docs/characters.md`). With it the character
   * functions read and write real records. Without it, and always in mock-only mode, they are the mock's.
   */
  characters?: Characters;
  /**
   * Where the instance keeps people's preferences (`docs/preferences.md`). With it a person's settings are
   * read and written for real. Without it, and always in mock-only mode, they are the mock's.
   */
  preferences?: KeptPreferences;
  /** Whether the person is suspended right now, asked when they make a character: one made then is held with the rest. */
  charactersHeld?: () => Promise<boolean>;
  /** The slugs of the characters the operator took down, which nobody but their owner may cast. */
  charactersTakenDown?: () => Promise<string[]>;
  provider?: PaymentProvider;
  /** Where people pay the instance for credits by card, when it takes cards. */
  sales?: PaymentProvider["cards"];
  pricing?: MarkupRule;
  /**
   * Whether the instance offers a capability, as its operator has set. What it doesn't offer is left out of every
   * listing and refused when asked for by name. Defaults to everything on the network.
   */
  offers?: (app: string) => boolean;
  /**
   * Where files people send are kept. The instance gives its own, over object storage and its database,
   * whether or not the rest is mocked. Without one, a store in memory is used: enough for a test.
   */
  media?: MediaStore;
}

/** A steady colour wash for a tile with no still, from the file's title. */
function artworkFor(name: string): MediaItem["artwork"] {
  let seed = 0;
  for (const letter of name) seed = (seed * 31 + letter.charCodeAt(0)) % 9973;
  return { hues: [seed % 360, (seed * 7) % 360, (seed * 13) % 360], seed: (seed % 40) + 1 };
}

/** A capability the instance doesn't offer was asked for by name. */
export class NotOffered extends Error {
  readonly app: string;

  constructor(app: string) {
    super(`${app} isn't offered here.`);
    this.name = "NotOffered";
    this.app = app;
  }
}

/** The instance offers it, and the key that asked isn't allowed it. */
export class NotForThisKey extends NotOffered {
  constructor(app: string | null) {
    super(app ?? "This");
    this.message = `${app ? `This key can’t use ${app}` : "This key works with certain models only, and this doesn’t say which it would use"}, so nothing was started. Whoever manages the key can change that on the API page.`;
    this.name = "NotForThisKey";
  }
}

/** Something that turns texts into vectors, one a text, each `dimensions` long. Not scaled or packed: the API client does both. */
export interface Embedder {
  /** The name a device keeps beside each vector it is given. */
  model: string;
  dimensions: number;
  embed(texts: ReadonlyArray<string>): Promise<number[][]>;
}

/** The conversations this process keeps in memory when it is given no store: mock-only mode, and tests. */
export function processConversations(): ConversationStore {
  return shared("conversations.store", memoryConversations);
}

/**
 * The apps that can make a picture and a video when they are asked for in words, and a video from one picture, the
 * one to try first in front.
 */
const JOB_CANDIDATES = { image: [...sessionAppsServing("text-to-image"), "text-to-image"], video: sessionAppsServing("text-to-video"), animate: sessionAppsServing("image-to-video").filter((app) => !takenBy(app)?.includes("last_frame")) } satisfies Record<keyof JobApps, string[]>;

const jobApps = (image: string | undefined, video: string | undefined, animate?: string): JobApps => ({ ...(image ? { image } : {}), ...(video ? { video } : {}), ...(animate ? { animate } : {}) });

/** How long a conversation is kept after its last message where `keepConversations` is off. */
export const CONVERSATION_IDLE_MS = 60 * 60_000;

/** The amounts offered to someone who pays by card, beside one of their own. They all give the same credits for a dollar. */
const CARD_PACKS_USD = [10, 25, 50, 100];
const NO_SALE = "The payment page didn't open, and nothing was charged. Try again.";

/** The most of their own jobs a person is listed at once: each one's cost is a read of its own. */
export const OWN_JOBS_MAX = 100;
/** How many recent jobs come with a person's usage. */
const USAGE_ENTRIES = 25;
/** What someone is told of a balance that isn't theirs to see. */
const WITHHELD: CreditBalance = { credits: 0, withheld: true, allowance: { granted: "0", spent: "0", available: "0", currency: "USD" } };
const DEMO_USER = { id: "usr_demo_adam", name: "Jo Rivera" };

/**
 * The one mock provider a process uses, so the operator console and the user app see the same users,
 * plans and packs: a pack the operator adds is the one users are offered.
 */
export function mockProvider(): PaymentProvider {
  return shared("provider", createMockProvider);
}

export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  const env = options.env ?? process.env;
  const engine = options.engine;
  const user = options.user ?? DEMO_USER;
  const pricing = options.pricing ?? USUAL_PRICING;
  const provider = options.provider ?? mockProvider();
  const mock = <T>(data: T): Sourced<T> => ({ data, source: "mock" });
  const here = options.offers ?? (() => true);
  const keyModels = options.keyModels ?? null;
  // A key with a list of its own narrows what the instance offers, and never widens it.
  const offers = (app: string): boolean => here(app) && keyMayRun(keyModels, app);
  const offered = <T extends { app: string }>(list: Sourced<T[]>): Sourced<T[]> => ({ ...list, data: list.data.filter((entry) => offers(entry.app)) });
  const mustOffer = (app: string | null | undefined): void => {
    if (app && !here(app)) throw new NotOffered(app);
    if (app && !offers(app)) throw new NotForThisKey(app);
  };
  /** For work that names no model, so a key held to some can't be shown to be keeping to them. */
  const mayRunAny = (): void => {
    if (keyModels) throw new NotForThisKey(null);
  };

  const workspaceId = options.workspaceId ?? null;
  /** The account that owns the credit, plan, usage and keys: the workspace, or the person. */
  const accountId = workspaceId ?? user.id;

  /** The person's role in the current account, from the provider. Where there are no workspaces they own their own. */
  const role = async (): Promise<WorkspaceRole> => {
    if (!workspaceId) return "owner";
    if (options.viaApiKey) return "member";
    const member = (await provider.workspaces.listMembers(workspaceId)).find((entry) => entry.user_id === user.id);
    if (!member) throw new NotAllowed("You're not a member of this workspace.");
    return member.role;
  };
  const allow = async (action: AccountAction): Promise<WorkspaceRole> => {
    const mine = await role();
    if (!can(mine, action)) throw new NotAllowed();
    return mine;
  };
  /** For calls that only make sense in a workspace. */
  const inWorkspace = (): string => {
    if (!workspaceId) throw new Error("Switch to a workspace first.");
    return workspaceId;
  };
  /** The jobs of the workspace being worked in, where they are real. */
  const jobsHere = workspaceId && !isMockOnly(env) ? (options.workspaceJobs ?? null) : null;
  const creditsPerUsd = retailRate(pricing) * pricing.creditsPerUsd;
  const limits = memberLimits(jobsHere, provider, pricing, creditsPerUsd);
  const thisMonth = (): Counted => ({ since: monthStart(), creditsPerUsd });
  /** A job of whoever is asking, as the workspace keeps it. */
  const jobOf = (id: string, jobId: string | null, app: string, credits: number) => startedIn({ id, job_id: jobId, workspace_id: inWorkspace(), user_id: options.viaApiKey ? null : user.id, key_id: options.apiKeyId ?? null, app, credits });
  /** Keeps who ran something that has no price first. It was paid for, so it is answered with whether or not that can be kept. */
  const keepJob = (app: string) => async (jobId: string): Promise<void> => {
    await jobsHere?.add(jobOf(jobId, jobId, app, 0)).catch((cause: unknown) => console.error(`[workspaces] who ran ${jobId} wasn't kept: ${cause instanceof Error ? cause.message : "unknown error"}`));
  };
  /** What is left of the most someone may spend here this month. Null: no limit of their own. */
  const withinLimit = (quote: Quote, left: number | null): Quote => (left === null ? quote : { ...quote, affordable: quote.affordable && quote.credits <= left, limit_left: left });
  /** What the person may still spend in this workspace this month. Null: as much as there is. */
  const leftToSpend = async (): Promise<number | null> => {
    const spend = workspaceId && !options.viaApiKey ? await limits.of(workspaceId, user.id) : null;
    return !spend || spend.limit === null ? null : Math.max(0, spend.limit - spend.spent);
  };
  /** Why something wasn't started, when it would pass what they may spend. Only an owner or an admin can raise that. */
  const overLimit = async (left: number, costs?: number): Promise<GenerationRefused> => {
    const members = await provider.workspaces.listMembers(inWorkspace());
    const who = members.find((member) => member.role === "owner" && member.user_id !== user.id)?.name ?? "an admin";
    return new GenerationRefused("insufficient_credits", `${costs === undefined ? "You’ve reached your limit for this month" : `This costs ${amountWords(costs, pricing)}, and you have ${amountWords(left, pricing)} left to spend this month`}. Ask ${who} to raise it. Nothing was started.`);
  };
  /** Refuses work that would spend from a workspace the person has left or the operator has suspended. */
  const mustSpend = async (): Promise<void> => {
    if (!workspaceId) return;
    await allow("spend");
    if ((await provider.workspaces.get(workspaceId))?.status === "paused") throw new NotAllowed("This workspace is suspended, so nothing can be made in it for now.");
    // What has no price first is let in while something is left, and counted once it is known.
    const left = await leftToSpend();
    if (left !== null && left <= 0) throw await overLimit(left);
  };
  /** Whether the instance's own money pays here, so nobody buys anything in this workspace. */
  const companyPays = async (): Promise<boolean> => workspaceId !== null && (await provider.workspaces.get(workspaceId))?.paid_by === "instance";
  /** The company's people are on one list, the Team in the console, so they are added and removed there. */
  const notCompany = async (): Promise<void> => {
    if (await companyPays()) throw new NotAllowed("The people in this workspace are managed in the console.");
  };
  const mustBuy = async (): Promise<void> => {
    await allow("manage_billing");
    if (await companyPays()) throw new NotAllowed("What is made in this workspace is already paid for, so there is nothing to buy here.");
  };
  /** Whose the things made here are: the workspace's, by this person. Null where there are no workspaces. */
  const owner: Owner | null = workspaceId ? (options.viaApiKey ? { scope: workspaceId, by: "API key", person: WORKSPACE_KEY } : { scope: workspaceId, by: user.name, person: user.id }) : null;
  /** Who is looking, for what is private to its maker. An API key of a workspace's own sees what was shared and what such keys made. */
  const looking = options.viaApiKey ? WORKSPACE_KEY : user.id;
  /** The same, for characters. */
  const casting = owner && { scope: owner.scope, person: owner.person };
  /** Whether the caller isn't told what is left in the workspace: its members, and its own API keys. */
  const balanceWithheld = async (): Promise<boolean> => workspaceId !== null && !seesBalance({ kind: "workspace", role: await role() });
  /** Why something wasn't started, when there isn't enough left. A member can't add any, so they are told who can. */
  const tooLittle = async (credits: number): Promise<GenerationRefused> => {
    if (!workspaceId || !(await balanceWithheld())) return new GenerationRefused("insufficient_credits", `This costs ${amountWords(credits, pricing)} and the balance doesn't cover it. Nothing was started.`);
    const [workspace, members] = await Promise.all([provider.workspaces.get(workspaceId), provider.workspaces.listMembers(workspaceId)]);
    const who = members.find((member) => member.role === "owner")?.name ?? "its owner";
    return new GenerationRefused("insufficient_credits", `${workspace?.name ?? "This workspace"} doesn't have enough left for this. Ask ${who} to add more. Nothing was started.`);
  };
  /** Whether something being made is theirs to follow or stop: in the account they are in, and made by them. */
  const isTheirs = (made: Owner | null): boolean => (made?.scope ?? null) === workspaceId && (made === null || made.person === looking);
  /** The sample library of the account, as the person sees it. */
  const samples = (filter?: MediaFilter): MediaItem[] => listStoredMedia(filter, workspaceId, looking);
  /** Chats are each person's own, in the account they were started in. */
  const chats: ConversationScope = {
    store: options.conversations ?? processConversations(),
    owner: { userId: user.id, workspace: owner },
    keepForMs: options.keepConversations ? null : CONVERSATION_IDLE_MS,
    place: options.desk ? "console" : "studio",
  };
  /** The instance's own keys. Null in mock-only mode, where keys are the mock's and nothing is kept. */
  const keys = isMockOnly(env) ? null : (options.apiKeys ?? null);
  const customerJobs = isMockOnly(env) ? mockCustomerJobs() : (options.customerJobs ?? null);
  const customersFrom = isMockOnly(env) ? "mock" : "live";
  /** Keeps who a shared key's job is for. What was started and paid for is answered with whether or not that can be kept. */
  const keepCustomer = async (id: string, jobId: string | null, app: string, customer: string | undefined): Promise<void> => {
    const job = startedFor({ id, job_id: jobId, account_id: user.id, customer: customer ?? null, app });
    if (!job || !customerJobs) return;
    // A sample job has its cost from the start.
    await customerJobs.add(isMockOnly(env) ? { ...job, job_id: id, cost_usd: sampleCost(app), check_at: null } : job).catch((cause: unknown) => console.error(`[customer-costs] who ${id} was for wasn't kept: ${cause instanceof Error ? cause.message : "unknown error"}`));
  };
  /** The instance's own characters. Null in mock-only mode, where they are the mock's and nothing is kept. */
  const kept = isMockOnly(env) ? null : (options.characters ?? null);
  /** The instance's own record of people's preferences. Null in mock-only mode, where they are the mock's and nothing is kept. */
  const keptPreferences = isMockOnly(env) ? null : (options.preferences ?? null);
  /** Whether the agent prices a video and waits for a yes. It asks when the person's choice can't be read. */
  const asksBeforeSpending = async (): Promise<boolean> => {
    try {
      return (await (keptPreferences ?? storedPreferences).get(user.id)).confirmBeforeSpending;
    } catch {
      return true;
    }
  };
  /** Who is looking at characters: a person, or a guest, who sees what was shared. */
  const viewer = options.user ? user.id : null;
  /** Whose character a call makes or changes. A character is a person's, so a caller who is nobody has none. */
  const characterOwner = (): string => {
    if (!options.user) throw new NotAllowed("Sign in to make a character.");
    return user.id;
  };
  /**
   * The kept character a message casts. Refused when it can't be cast any more: it was deleted, made
   * private, its owner is suspended, or the operator took it down and the caller isn't its owner.
   */
  const castOf = async (slug: string | undefined): Promise<Character | null> => {
    if (!kept || !slug) return null;
    const character = await kept.get(viewer, slug, workspaceId);
    const taken = character && !character.mine ? ((await options.charactersTakenDown?.()) ?? []).includes(slug) : false;
    if (!character || taken) throw new NotAvailable("characters", "That character isn't available any more, so nothing was sent or made.");
    return character;
  };
  /**
   * Whose keys a call is about, and where they spend from. In someone's own workspace, and in the team's, a key is the
   * person's. In anyone else's it is the workspace's, with nobody behind it. A caller who is nobody has none.
   */
  const keyPlace = async (): Promise<{ userId: string; workspaceId: string | null; madeBy: string | null }> => {
    if (!options.user) throw new NotAllowed("Sign in to make and see API keys.");
    if (workspaceId === null || workspaceId === user.id) return { userId: user.id, workspaceId: null, madeBy: null };
    return (await companyPays()) ? { userId: user.id, workspaceId, madeBy: null } : { userId: workspaceId, workspaceId, madeBy: user.id };
  };
  /** A workspace's key says who made it by their id. Here it is said by name, while they are still in it. */
  const namedKeys = async <Key extends ApiKey>(some: Key[]): Promise<Key[]> => {
    const names = some.some((key) => key.created_by) ? await memberNames() : null;
    return some.map((key) => ({ ...key, created_by: (key.created_by && names?.get(key.created_by)) || null }));
  };
  const namedKey = async <Key extends ApiKey>(key: Key | null): Promise<Key | null> => (key && (await namedKeys([key]))[0]) ?? null;
  const media = options.media ?? shared("media.store", () => createMediaStore({ records: memoryUploadRecords(), storage: memoryStorage() }));
  /**
   * Whose library a file goes to: the person's own, or the workspace's. A caller with neither (a guest, or an
   * API key of a personal account, which no person stands behind yet) has no library of files: it is shown
   * none and can add none, so nobody's files are ever the default account's.
   */
  const mediaAccount = options.user || workspaceId ? { userId: looking, workspaceId } : null;
  /** A stored file as a library item. `by` is who added it, by name, in a workspace's library. */
  const uploaded = (file: StoredMedia, by: string | null): MediaItem => ({
    mine: true,
    // What a workspace's own key made has no maker to keep it to.
    shared: file.shared || file.added_by === WORKSPACE_KEY,
    id: file.id,
    kind: file.kind,
    // A character's own picture is a file from a device, like any upload.
    source: file.source === "character" ? "upload" : file.source,
    title: file.title,
    // Nothing on the network can look at a picture yet, so a made one is described by what was asked for.
    description: file.prompt ?? (file.kind === "image" ? "A picture you uploaded." : "A video you uploaded."),
    tags: [],
    app: file.app,
    prompt: file.prompt,
    aspect: file.aspect,
    duration_seconds: file.clip && Math.round(file.clip.seconds * 10) / 10,
    created_at: file.created_at,
    // The instance's own address for the file, which answers with a short-lived one on storage.
    image: file.kind === "image" ? `/api/media/${file.id}` : null,
    video: file.kind === "video" ? `/api/media/${file.id}` : null,
    artwork: artworkFor(file.title),
    made_by: by,
  });
  /**
   * A character's pictures in mock-only mode: a file the person sent, or a picture in the sample library,
   * which counts as made here.
   */
  const samplePictures: CharacterPictures = {
    async find(ownerId, id) {
      const file = await media.find(id);
      if (file) return file.kind === "image" && file.added_by === ownerId ? { id, url: pictureUrl(id), made: file.source === "generation", own: file.source === "character" } : null;
      const item = samples().find((entry) => entry.id === id && entry.kind === "image" && entry.image !== null);
      return item?.image ? { id, url: item.image, made: item.source === "generation", own: false } : null;
    },
    url: pictureUrl,
    async discard(_ownerId, id) {
      const file = await media.find(id);
      if (file?.source === "character" && mediaAccount) await media.remove(mediaAccount, id);
    },
  };
  /** The names behind a workspace's member ids, for "added by". Nobody is named where there are no workspaces. */
  const memberNames = async (): Promise<Map<string, string>> => (workspaceId ? new Map((await provider.workspaces.listMembers(workspaceId)).map((entry) => [entry.user_id, entry.name])) : new Map());
  /** The account's uploads, newest first, as library items. */
  const uploads = async (): Promise<MediaItem[]> => {
    const files = mediaAccount ? await media.list(mediaAccount) : [];
    if (files.length === 0) return [];
    const names = await memberNames();
    return files.flatMap((file) => {
      const item = uploaded(file, names.get(file.added_by) ?? null);
      return workspaceId ? (seenBy(item, file.added_by, looking) ?? []) : item;
    });
  };
  /**
   * How long the video a request changes is, once it is known that its model takes it. A model refuses one that is
   * too long or too large only after it has been paid, so it is measured here, before anything is priced or started.
   * Undefined for a request that says its own length.
   */
  const lengthOfSource = async (request: GenerationRequest): Promise<number | undefined> => {
    if (!clipRulesFor(request.app)) return undefined;
    if (!request.source) throw new InputRefused("input_required", "Add the video to change. What it costs depends on how long it is.");
    const id = /^\/api\/media\/([\w-]+)$/.exec(request.source)?.[1] ?? request.source;
    const own = (await uploads()).find((item) => item.id === id);
    const item = own ?? (onTheNetwork ? undefined : samples().find((entry) => entry.id === id));
    if (!item) throw new InputRefused("input_not_found", "The source isn't in your library. Add the video there first, so it can be measured, then choose it.");
    if (item.kind !== "video") throw new InputRefused("input_wrong_kind", `The source has to be a video. “${item.title}” isn't.`);
    const file = own ? await media.find(id) : null;
    // A sample has no file: it is as long as it says, and an ordinary size.
    const clip: Clip | null = own ? await media.clipOf(id) : { seconds: item.duration_seconds ?? 5, width: 1280, height: 720, fps: 24 };
    const problem = clipProblem(request.app, clip, file?.size_bytes);
    if (problem || !clip) throw new InputRefused("input_unsuitable", problem ?? "That video can’t be used.");
    return clip.seconds;
  };
  /** The uploads a message attaches, or the history sent with it did, which the agent can't look up for itself. */
  const attachedUploads = async (input: SendMessageInput): Promise<MediaItem[]> => {
    const wanted = new Set([...(input.attachment_ids ?? []), ...(input.history ?? []).flatMap((entry) => entry.attachment_ids ?? [])]);
    return wanted.size > 0 ? (await uploads()).filter((item) => wanted.has(item.id)) : [];
  };
  /**
   * Whether this instance runs on the network. Sample results are for a mock-only instance: on the network,
   * what is still mocked and has no runner is refused and not answered with a sample (docs/generation.md, G3).
   */
  const onTheNetwork = !isMockOnly(env) && !!engine;
  let networkApps: Promise<Set<string>> | null = null;
  /** Whether a runner offers an app now. Always true off the network, where the mock offers everything. */
  const onNetwork = async (app: string): Promise<boolean> => {
    if (!onTheNetwork || !engine) return true;
    networkApps ??= listOfferingsLive(engine).then((offerings) => new Set(offerings.map((offering) => offering.app)));
    return (await networkApps).has(app);
  };
  /**
   * Real jobs, for a person with a key of their own on an instance that can keep what they make. Null in
   * mock-only mode. On the network a caller without one is refused, and never given a sample.
   */
  const network =
    onTheNetwork && engine && options.generations && options.describeProfile && resolveSource("createGeneration", env) === "live"
      ? createLiveGenerations({
          engine: { url: engine.url, ...(options.builderKey ? { token: options.builderKey } : {}) },
          account: mediaAccount ?? { userId: looking, workspaceId },
          apiKeyId: options.apiKeyId ?? null,
          ...(options.openLimit ? { openLimit: options.openLimit } : {}),
          newWork: options.newWork,
          ...(options.noticeWanted ? { noticeWanted: options.noticeWanted } : {}),
          store: options.generations,
          media,
          profileFor: options.describeProfile,
          offerings: () => networkOfferingsLive(engine),
          pricing,
          artworkFor,
          origin: options.origin,
          ...(options.background ? { background: options.background } : {}),
        })
      : null;
  // On the network, credits are real and nothing gives them away: they are paid for by card, or given in the console.
  const sellsForReal = onTheNetwork && pricing.keptBack === true;
  const creditsPaidFor = (usd: number): number => Math.floor(usd * pricing.creditsPerUsd + 1e-9);
  const paidForByCard = (): void => {
    if (options.sales || sellsForReal) throw new Error("Credits are paid for by card here. Start a purchase instead.");
  };
  const live = options.builderKey && mediaAccount ? network : null;
  /**
   * Starts something in a workspace, counted for whoever asked before it starts: two at once can't both take the last of
   * what they may spend. The id is known from the reference, so sending it again counts it once.
   */
  const startCounted = async (run: LiveGenerations, jobs: WorkspaceJobStore, workspace: string, request: GenerationRequest, inputs: GenerationInput[], ref: string, seconds?: number): Promise<Generation> => {
    const id = await referencedId({ userId: looking, workspaceId: workspace }, ref);
    const { credits } = await run.quote(request, seconds);
    const reserved = await jobs.reserve(jobOf(id, null, request.app, credits), thisMonth());
    if (!reserved.room) throw await overLimit(reserved.left, credits);
    try {
      return await run.create(request, inputs, ref, seconds);
    } catch (cause) {
      // With no record of it, nothing was started. Where that can't be read, it goes on being counted.
      const gone = (await options.generations?.get(id).catch(() => undefined)) === null;
      if (gone) await jobs.remove(id).catch(() => undefined);
      throw cause;
    }
  };
  const mustBeAble = (app: string): never => {
    throw new NotAvailable(app, NO_BUDGET);
  };
  /** The generations of the account being worked in, with each finished one saved to its library. */
  const generationsHere = (filter?: GenerationFilter): Generation[] => {
    const all = listStoredGenerations(workspaceId, looking, filter).map(priced);
    for (const generation of all) if (generation.state === "succeeded") addGenerationToLibrary(generation, generationOwner(generation.id) ?? null);
    return all;
  };

  /**
   * The engine as the signed-in user, when the agent runs on the live language model. Null leaves the agent
   * and its model menu on the mock together, so invented and real models are never mixed.
   */
  const engineFor = (name: ApiFunctionName): EngineConfig | null => (resolveSource(name, env) === "live" && engine && options.builderKey ? { url: engine.url, token: options.builderKey } : null);
  const agentEngine = (): EngineConfig | null => engineFor("sendMessage");
  /**
   * The language app a job goes to and the model its runners declare: the one the person picked, or the first
   * with a runner free. The name is never guessed from the app's, and runners that name different models get none.
   */
  const languageModel = async (offerings: Offering[], picked?: string): Promise<{ app: string; model: string | null }> => {
    const models = picked ? [] : await liveAgentModels(offerings);
    const app = picked ?? (models.find((model) => !model.busy) ?? models[0])?.app ?? offerings.find((offering) => isLanguageApp(offering.app))?.app ?? "chat";
    const declared = (await options.describeApps?.([app], true))?.find((entry) => entry.app === app)?.model ?? null;
    return { app, model: declared?.includes(" or ") ? null : declared };
  };
  const liveAgentModels = async (read?: Offering[]): Promise<AgentModel[]> => {
    if (!engine) return [];
    const offerings = read ?? (await shownOfferingsLive(engine));
    const languageApps = [...new Set(offerings.map((offering) => offering.app).filter(isLanguageApp))];
    const models = options.describeApps ? await options.describeApps(languageApps) : [];
    return agentModelsFrom(offerings, models).filter((model) => offers(model.app));
  };
  /** How a message is decided: by the live model when there is one to ask, otherwise by the mock agent. */
  const agentFor = async (input: SendMessageInput): Promise<AgentOptions> => {
    // A kept character is cast in words: its look goes in front of what the model is asked for.
    const cast = kept ? { cast: await castOf(input.character_slug) } : {};
    return { ...(options.desk ? await deskAgent(options.desk) : await agentWith(input)), ...cast, price: (credits) => amountWords(credits, pricing) };
  };
  /** What a picture and a video are made with, among what this instance offers and a runner serves. */
  const appsOnOffer = async (): Promise<JobApps> => {
    // An instance on the network makes only what a runner offers, and says so about the rest. A picture is
    // made with a session model that stands in for the capability or, failing that, the capability's own
    // runners: the session model costs less and has answered each time it was asked. A video
    // is made only with a session model: no other runner's way of being asked for one is known
    // (docs/generation.md, section 17). One shot is made at a time, so nothing of several shots is offered.
    const first = async (apps: string[]): Promise<string | undefined> => {
      if (!live) return undefined;
      for (const app of apps) if (offers(app) && (await onNetwork(app)) && (await options.describeProfile?.(app))) return app;
      return undefined;
    };
    const [image, video, animate] = await Promise.all([first(JOB_CANDIDATES.image), first(JOB_CANDIDATES.video), first(JOB_CANDIDATES.animate)]);
    return jobApps(image, video, animate);
  };
  /** The model's answer to these messages, asked for with this key. */
  const answerFrom = async (asking: EngineConfig, offerings: Offering[], messages: ChatRequest["messages"], max_tokens: number, ref: string, picked?: string): Promise<{ answer: string; app: string }> => {
    const { app, model } = await languageModel(offerings, picked);
    if ((await options.newWork?.()) === "closed") throw updatingNow();
    return { app, answer: await chatLive(asking, { app, model, messages, max_tokens, operation_ref: `${ref}-${crypto.randomUUID()}` }, keepJob(app)) };
  };
  /**
   * The console's chat. It asks before making anything, a picture included, and a turn that has read something
   * about the instance only ever answers: names and labels in what it read are other people's words, and none of
   * them may start a paid job.
   */
  const again = (route: { name: string; words: string }, looked: ReadonlyArray<Looked>): boolean => looked.some(({ name, words }) => name === route.name && words.toLowerCase() === route.words.toLowerCase());
  const deskAgent = async (desk: Desk): Promise<AgentOptions> => {
    const sample = resolveSource("sendMessage", env) !== "live" || !engine;
    const offered = (answer: DeskChange): AgentThought => {
      if ("change" in answer) return { route: { action: "reply", text: `I can ${answer.change.asks}. ${answer.change.effect}` }, app: null, change: answer.change, stays: true };
      return { route: "said" in answer ? { action: "reply", text: answer.said } : { action: "ask", text: "ask" in answer ? answer.ask : answer.missing }, app: null, stays: true, ...("ask" in answer && answer.rows ? { found: { rows: answer.rows, jobs: [] } } : {}) };
    };
    const think: Think = async (history, say) => {
      // A change asked for in so many words needs no model to be understood, and works with none on offer.
      const before = history.findLast(({ role }) => role === "assistant")?.content ?? "";
      const asked = changeFromWords(history);
      if (asked) await say("Finding what to change", "");
      const direct = asked && (await desk.change(asked.change, asked.words, before));
      if (direct && (sample || !("missing" in direct))) return offered(direct);
      const read = async (lookup: DeskLookup, words: string): Promise<DeskFinding> => {
        await say(lookup.doing, "");
        return lookup.run(words).catch((cause: unknown) => {
          console.error(`[console-chat] ${lookup.name} couldn't be read: ${cause instanceof Error ? cause.message : "unknown error"}`);
          const said = "I couldn’t read that just now. Try again in a moment.";
          return { title: `${lookup.doing} didn’t work`, detail: "Nothing was read.", text: "This couldn't be read just now.", said };
        });
      };
      const shown = (finding: DeskFinding) => ({ rows: finding.rows ?? [], jobs: finding.jobs ?? [], ...(finding.more ? { more: finding.more } : {}), ...(finding.update ? { update: finding.update } : {}) });
      const answeredBy = async (lookup: DeskLookup, words: string): Promise<AgentThought> => {
        const finding = await read(lookup, words);
        return { route: { action: "reply", text: finding.said }, app: null, looked: [step("tool", finding.title, finding.detail, null, 0)], found: shown(finding) };
      };
      const unseen = unseenFromWords(history, desk.lookups);
      if (unseen) return answeredBy(unseen, history.findLast(({ role }) => role === "user")?.content ?? "");
      // The chat's own key, so someone with no budget of their own still has answers. With nothing left in the chat's, it says so.
      const asking = sample ? null : { url: engine.url, token: await desk.key() };
      const apps = sample ? jobApps(["text-to-image"].find(offers), ["text-to-video"].find(offers)) : live ? await appsOnOffer() : jobApps(JOB_CANDIDATES.image[0], JOB_CANDIDATES.video[0]);
      const can: RouteOptions = { image: !!apps.image, video: !!apps.video, film: false, animate: false, watch: false };
      const offerings = asking ? (await listOfferingsLive(asking)).filter((offering) => offers(offering.app)) : [];
      if (asking && !hasLanguageModel(offerings)) throw new NotAvailable("chat", NO_CHAT);
      const last = history.findLast((turn) => turn.role === "user")?.content ?? "";
      const looked: Looked[] = [];
      const steps: ScriptedStep[] = [];
      let found: DeskFinding | null = null;
      let app: string | null = null;
      for (;;) {
        let route: DeskRoute | null;
        if (asking) {
          const answered = await answerFrom(asking, offerings, deskMessages(history, desk, can, looked), DESK_MAX_TOKENS, "console-chat");
          app = answered.app;
          route = parseDeskRoute(answered.answer, desk.lookups);
          // It answers from what was read. Before anything has been, a question a lookup covers is looked up, not asked back or guessed at.
          if (looked.length === 0 && (!route || route.action === "ask" || route.action === "reply")) route = lookFromWords(history, desk.lookups, route?.action === "reply") ?? route;
          // With the facts in hand it says them. Asking for more, or for the same again, falls back on the lookup's own words.
          else if (looked.length > 0 && route && (route.action === "ask" || (route.action === "look" && again(route, looked)))) route = null;
        } else {
          if (!found) await latency(400, 700);
          route = deskFromWords(last, desk.lookups, found);
        }
        // Never after something was read: what is in it is other people's words.
        if (route?.action === "change") {
          if (looked.length === 0) return { ...offered(await desk.change(route.change, route.words, before)), app };
          route = null;
        }
        const lookup = route?.action === "look" ? desk.lookups.find(({ name }) => name === (route as { name: string }).name) : undefined;
        if (route?.action === "look" && lookup && looked.length < LOOKS_MAX) {
          if (lookup.unseen) return { ...(await answeredBy(lookup, route.words)), app };
          const finding = await read(lookup, route.words);
          looked.push({ name: lookup.name, words: route.words, text: finding.text });
          steps.push(step("tool", finding.title, finding.detail, null, 0));
          // What the answer rests on is the last thing read that has something to show.
          if (!found || finding.rows?.length || finding.jobs?.length) found = finding;
          continue;
        }
        const spoken = route && route.action !== "look" && !(looked.length > 0 && (route.action === "image" || route.action === "video" || route.action === "film")) ? route : null;
        if (!spoken && !found) throw new Error("The model answered with nothing.");
        return {
          route: spoken ?? { action: "reply", text: found?.said ?? "" },
          app,
          can,
          apps,
          ...(found ? { looked: steps, found: shown(found) } : {}),
        };
      }
    };
    const making = sample
      ? {
          make: async (request: GenerationRequest) => priced(createStoredGeneration(request, 0, owner, undefined, user.id)),
          quote: async (request: GenerationRequest) => ({ credits: quoteCredits(request, pricing), approximate: false, affordable: true }),
        }
      : live
        ? { make: (request: GenerationRequest) => live.create(request, []), quote: (request: GenerationRequest) => live.quote(request) }
        : { make: async () => mustBeAble("text-to-video"), quote: async () => mustBeAble("text-to-video") };
    return { desk: true, confirm: true, can: { image: true, video: true, film: false, animate: false, watch: false }, think, ...making, ...(options.background ? { background: options.background } : {}) };
  };
  const agentWith = async (input: SendMessageInput): Promise<AgentOptions> => {
    const asking = agentEngine();
    // With no key to ask with on the network, nothing is made and nothing is made up: the turn says why.
    if (!asking && onTheNetwork) return { can: { image: false, video: false, film: false, animate: false, watch: false }, think: async () => mustBeAble("chat") };
    if (!asking) return { can: { image: offers("text-to-image"), video: offers("text-to-video"), film: offers("text-to-video"), animate: offers("image-to-video"), watch: true } };
    const canMake = (apps: JobApps): RouteOptions => ({ image: !!apps.image, video: !!apps.video, film: false, animate: !!apps.animate, watch: false });
    // What was attached or cast decides the turn before the model is asked, so the network is read first.
    // Otherwise it is read with the decision, and a slow engine doesn't hold up the message.
    const given = (input.attachment_ids?.length ?? 0) > 0 || !!input.character_slug || /https?:\/\/\S+/.test(input.text);
    const chosen = given ? await appsOnOffer() : null;
    const before: RouteOptions = chosen ? canMake(chosen) : { image: !!live && JOB_CANDIDATES.image.some(offers), video: !!live && JOB_CANDIDATES.video.some(offers), film: false, animate: false, watch: false };
    return {
      can: before,
      ...(chosen ? { apps: chosen } : {}),
      ...(options.background ? { background: options.background } : {}),
      ...(live ? { make: async (request: GenerationRequest) => {
        // What was planned in a conversation may have been planned by someone who could use more than this key.
        mustOffer(request.app);
        return live.create(request, request.first_frame ? resolveInputs(request, await uploads()) : []);
      }, madePicture: async (id: string) => {
        const made = await live.get(id);
        if (made?.state === "succeeded") return (await uploads()).find((item) => item.id === made.media_id) ?? null;
        return made && made.state !== "failed" ? "making" : null;
      }, quote: async (request: GenerationRequest) => {
        mustOffer(request.app);
        return live.quote(request);
      }, confirm: await asksBeforeSpending() } : {}),
      think: async (history, _say, picture) => {
        const apps = chosen ?? (await appsOnOffer());
        const can = canMake(apps);
        // The model the person picked, or on Auto the first with a runner free.
        const offerings = (await listOfferingsLive(asking)).filter((offering) => offers(offering.app));
        // A job nobody can run fails before it starts, so it isn't sent.
        if (!hasLanguageModel(offerings)) throw new NotAvailable("chat", NO_CHAT);
        if (input.agent_model && !offerings.some((offering) => offering.app === input.agent_model)) {
          throw new NotAvailable(input.agent_model, "That model isn't available right now, so nothing was made or charged. Pick another, or Auto.");
        }
        // What the device remembers goes to the model with this message and nowhere else.
        const { app, answer } = await answerFrom(asking, offerings, routingMessages(history, can, memoriesFrom(input.memories), picture), ROUTE_MAX_TOKENS, "agent", input.agent_model);
        const route = parseRoute(answer);
        if (!route) throw new Error("The model answered with nothing.");
        return { route, app, can, apps };
      },
    };
  };
  /** A sample generation at this instance's own prices. One that cost nothing still does. */
  const priced = (generation: Generation): Generation => (generation.credits_charged === 0 ? generation : { ...generation, credits_charged: quoteCredits(sizedAs(generation.request, generationSeconds(generation.id)), pricing) });
  const creditsOf = async (id: string): Promise<number> => {
    const allocation = await provider.budgets.getAllocation(id);
    return allocation ? balanceInCredits(allocation, pricing) : 0;
  };
  /** What is left in one of a person's workspaces, as far as their part in it lets them know. */
  const leftIn = async (id: string, mine: WorkspaceRole): Promise<Pick<AccountSummary, "credits" | "withheld" | "low">> => {
    if (!seesBalance({ kind: "workspace", role: mine })) return { credits: 0, withheld: true };
    const allocation = await provider.budgets.getAllocation(id);
    if (!allocation) return { credits: 0 };
    const granted = Number(allocation.granted.amount);
    return { credits: balanceInCredits(allocation, pricing), ...(granted > 0 && Number(allocation.available.amount) <= granted * LOW_SHARE ? { low: true as const } : {}) };
  };

  const balance = async (): Promise<CreditBalance> => {
    if (await balanceWithheld()) return WITHHELD;
    const allocation = await provider.budgets.getAllocation(accountId);
    if (!allocation) {
      return { credits: 0, allowance: { granted: "0", spent: "0", available: "0", currency: "USD" } };
    }
    return {
      credits: balanceInCredits(allocation, pricing),
      allowance: {
        granted: allocation.granted.amount,
        spent: allocation.spent.amount,
        available: allocation.available.amount,
        currency: allocation.available.currency,
      },
    };
  };

  /** Whether workspaces are the instance's own and not the mock's. */
  const forReal = !isMockOnly(env) && options.workspaceJobs !== undefined;
  const told = <T>(data: T): Sourced<T> => ({ data, source: forReal ? "live" : "mock" });
  const pause = async (least: number, most: number): Promise<void> => (forReal ? undefined : latency(least, most));
  const usedBy = (id: string): Promise<MemberUsage[]> => (forReal && options.workspaceJobs ? options.workspaceJobs.byMember(id, creditsPerUsd) : provider.usage.getUsageByMember(id, pricing));

  return {
    async listAccounts() {
      await pause(80, 160);
      const supported = provider.features.workspaces;
      const [memberships, invitations] = supported ? await Promise.all([provider.workspaces.listForUser(user.id), provider.workspaces.listInvitationsForUser(user.id)]) : [[], []];
      const mayStill = supported ? await leftToSpend() : null;
      const workspaces = await Promise.all(
        memberships.map(async ({ workspace, role: mine }): Promise<AccountSummary> => ({
          id: workspace.id,
          kind: "workspace",
          name: workspace.name,
          role: mine,
          paid_by: workspace.paid_by ?? "customer",
          ...(await leftIn(workspace.id, mine)),
          ...(workspace.id === workspaceId && mayStill !== null ? { limit_left: mayStill } : {}),
          status: workspace.status,
          member_count: workspace.member_count,
        })),
      );
      // Only where there are no workspaces is a person's account anything but one.
      const accounts = workspaces.length > 0 ? workspaces : [{ id: user.id, kind: "personal" as const, name: user.name, role: "owner" as const, paid_by: pricing.inDollars ? "instance" as const : "customer" as const, credits: await creditsOf(user.id), status: "active" as const, member_count: 1 }];
      return told({
        // A workspace the person has since left is no longer theirs to work in.
        current: (accounts.find((entry) => entry.id === workspaceId) ?? accounts[0]!).id,
        accounts,
        invitations,
        workspaces_supported: supported,
      });
    },
    async createWorkspace(name) {
      if (!provider.features.workspaces) throw new UnsupportedByProvider(provider.name, "workspaces");
      await pause(300, 500);
      return told(await provider.workspaces.create({ name, ownerId: user.id }));
    },
    async getWorkspace() {
      if (!workspaceId) return told(null);
      await pause(120, 240);
      const mine = await role();
      const [workspace, members, usage, limited, invitations] = await Promise.all([
        provider.workspaces.get(workspaceId),
        provider.workspaces.listMembers(workspaceId),
        usedBy(workspaceId),
        limits.all(workspaceId),
        can(mine, "manage_members") ? provider.workspaces.listInvitations(workspaceId) : [],
      ]);
      if (!workspace) return told(null);
      const everyone = can(mine, "view_all_usage");
      return told({
        workspace,
        role: mine,
        viewer_id: user.id,
        members: members.map((member) => {
          const told = everyone || member.user_id === user.id;
          const used = told ? usage.find((row) => row.member_id === member.user_id) : undefined;
          return { ...member, credits: used?.credits ?? null, jobs: used?.jobs ?? null, last_used_at: used?.last_used_at ?? null, limit: (told && limited[member.user_id]) || null };
        }),
        invitations,
      });
    },
    async renameWorkspace(name) {
      const id = inWorkspace();
      await allow("rename");
      await pause(200, 350);
      return told(await provider.workspaces.rename(id, name));
    },
    async inviteMember({ email, role: invitedRole }) {
      const id = inWorkspace();
      await allow("manage_members");
      await notCompany();
      await pause(300, 500);
      return told(await provider.workspaces.invite(id, { email, role: invitedRole, invitedBy: user.id }));
    },
    async revokeInvitation(invitationId) {
      const id = inWorkspace();
      await allow("manage_members");
      // Only an invitation to this workspace: an id from another one is not this admin's to cancel.
      if (!(await provider.workspaces.listInvitations(id)).some((entry) => entry.id === invitationId)) return told(false);
      await pause(150, 300);
      await provider.workspaces.revokeInvitation(invitationId);
      return told(true);
    },
    async getInvitation(token) {
      await pause(80, 160);
      return told(await provider.workspaces.getInvitation(token));
    },
    async acceptInvitation(token) {
      await pause(300, 500);
      return told((await provider.workspaces.acceptInvitation(token, user.id)).workspace);
    },
    async declineInvitation(token) {
      await pause(150, 300);
      await provider.workspaces.declineInvitation(token);
      return told(true);
    },
    async setMemberRole(userId, nextRole) {
      const id = inWorkspace();
      const mine = await role();
      const target = (await provider.workspaces.listMembers(id)).find((entry) => entry.user_id === userId);
      if (!target) throw new Error("That person isn't a member of this workspace.");
      if (!canChangeRole(mine, target.role)) throw new NotAllowed();
      await notCompany();
      await pause(200, 350);
      return told(await provider.workspaces.setMemberRole(id, userId, nextRole));
    },
    async setMemberLimit(userId, credits) {
      const id = inWorkspace();
      const mine = await role();
      const target = (await provider.workspaces.listMembers(id)).find((entry) => entry.user_id === userId);
      if (!target) throw new Error("That person isn't a member of this workspace.");
      // Whoever may change what someone is here may say what they can spend, and nobody limits the owner.
      if (!canChangeRole(mine, target.role)) throw new NotAllowed();
      await notCompany();
      await pause(200, 350);
      await limits.set(id, userId, memberLimit(credits));
      return told((await limits.all(id))[userId] ?? null);
    },
    async removeMember(userId) {
      const id = inWorkspace();
      const mine = await role();
      if (userId === user.id) throw new Error("To go yourself, leave the workspace.");
      const target = (await provider.workspaces.listMembers(id)).find((entry) => entry.user_id === userId);
      if (!target) return told(false);
      if (!canRemoveMember(mine, target.role)) throw new NotAllowed();
      await notCompany();
      await pause(200, 350);
      await provider.workspaces.removeMember(id, userId);
      return told(true);
    },
    async leaveWorkspace() {
      const id = inWorkspace();
      if (await companyPays()) {
        await role();
        if (!options.leaveCompany) throw new NotAllowed("Ask whoever runs this instance to take you off the Team.");
        await options.leaveCompany(id);
        return told(true);
      }
      if (!canLeave(await role())) throw new NotAllowed("Transfer the workspace to someone else before you leave it.");
      await pause(200, 350);
      await provider.workspaces.removeMember(id, user.id);
      return told(true);
    },
    async transferOwnership(toUserId) {
      const id = inWorkspace();
      await allow("transfer_ownership");
      await pause(300, 500);
      const moved = await provider.workspaces.transferOwnership(id, toUserId);
      // An owner spends as they like, and nobody could take a limit off them.
      await limits.set(id, toUserId, null);
      return told(moved);
    },
    async getMemberUsage() {
      const id = inWorkspace();
      await allow("view_all_usage");
      await pause(120, 240);
      const [rows, members, users] = await Promise.all([usedBy(id), provider.workspaces.listMembers(id), forReal ? [] : provider.identity.listUsers()]);
      const keys = await listStoredKeys(id, user.id);
      return told(
        rows.map((row): MemberUsageRow => {
          const figures = { credits: row.credits, jobs: row.jobs, last_used_at: row.last_used_at };
          if (row.key_id) return { kind: "key", id: row.key_id, name: keys.find((key) => key.id === row.key_id)?.label ?? "API key", role: null, ...figures };
          const member = members.find((entry) => entry.user_id === row.member_id);
          if (member) return { kind: "member", id: member.user_id, name: member.name, role: member.role, ...figures };
          return { kind: "former_member", id: row.member_id ?? "", name: users.find((entry) => entry.id === row.member_id)?.name ?? "Former member", role: null, ...figures };
        }),
      );
    },

    async listAgentModels() {
      if (resolveSource("listAgentModels", env) === "live" && onTheNetwork) {
        return { data: await liveAgentModels(), source: "live" };
      }
      await latency(80, 200);
      return offered(mock(MOCK_AGENT_MODELS.map((model) => ({ ...model }))));
    },

    async listOfferings() {
      if (resolveSource("listOfferings", env) === "live" && engine) {
        return offered({ data: await shownOfferingsLive(engine), source: "live" });
      }
      await latency();
      return offered(mock(listedOnce(MOCK_OFFERINGS)));
    },
    async runCapability(app, request, customer) {
      if ((await options.newWork?.()) === "closed") throw updatingNow();
      mustOffer(app);
      await mustSpend();
      // On the network a run is a real, paid job with the person's own key, and never answered with a sample.
      if (onTheNetwork && engine && resolveSource("runCapability", env) === "live") {
        if (!options.builderKey) return mustBeAble(app);
        if (!(await onNetwork(app))) throw new NotAvailable(app, "No compute operator is offering this right now, so nothing was sent or charged.");
        if (typeof request !== "object" || request === null || Array.isArray(request)) throw new NotAvailable(app, "The request body has to be a JSON object, so nothing was sent or charged.");
        const body = request as Record<string, unknown>;
        if (isSessionApp(app)) throw new NotAvailable(app, "This model takes more than one request, so it can’t be run directly: make a picture or a video with it instead. Nothing was sent or charged.");
        const run = await runCapabilityLive({ url: engine.url, token: options.builderKey }, app, body, pricing, (jobId) => Promise.all([keepCustomer(jobId, jobId, app, customer), keepJob(app)(jobId)]).then(() => undefined));
        return { data: run, source: "live" };
      }
      await latency(500, 900);
      const rate = MOCK_OFFERINGS.find((offering) => offering.app === app)?.rate_low;
      const cost = (seconds: number) => Number(rate?.price_usd ?? 0) * (rate?.unit === "seconds" ? seconds : 1);
      const run = runStoredCapability(app, request, (seconds) => creditsFor(cost(seconds), app, pricing));
      const job_id = noteCapabilityRun({ account: accountId, app, cost: cost(run.elapsed_ms / 1000), elapsedMs: run.elapsed_ms });
      await keepCustomer(job_id, job_id, app, customer);
      return mock({ ...run, job_id });
    },
    async getRunCost(jobId) {
      if (onTheNetwork && engine && resolveSource("getRunCost", env) === "live") {
        return { data: options.builderKey ? await readRunCostById({ url: engine.url, token: options.builderKey }, jobId, pricing) : null, source: "live" };
      }
      await latency(60, 140);
      const job = madeJobs().find(({ id, account }) => id === jobId && account === accountId);
      return mock(job ? { credits_charged: creditsFor(job.cost, job.app, pricing), credits_final: true } : null);
    },
    async listShowcase() {
      await latency();
      return mock(MOCK_SHOWCASE);
    },
    async listPromptStarters() {
      await latency(60, 120);
      return mock(MOCK_STARTERS);
    },

    async createGeneration(request, operationRef) {
      // Asked first: what was started is answered with even if it couldn't be started now, as when it took the last credits.
      const earlier = operationRef === undefined ? null : live ? await live.startedAs(operationRef, request) : null;
      if (earlier) return { data: earlier, source: "live" };
      const mockId = operationRef === undefined || onTheNetwork ? undefined : await referencedId({ userId: user.id, workspaceId }, operationRef);
      const startedHere = (): Generation | null => {
        const made = mockId === undefined ? null : readStoredGeneration(mockId);
        if (made) mustBeSameRequest(made, request);
        return made && priced(made);
      };
      const made = startedHere();
      if (made) return mock(made);
      // A real one waits in line instead (`generation/live.ts`).
      if (!live && (await options.newWork?.()) === "closed") throw updatingNow();
      mustOffer(request.app);
      // Checked against the caller's own library before anything is charged.
      const named = [request.first_frame, request.last_frame, request.source, ...(request.references ?? [])].some(Boolean);
      const inputs = resolveInputs(request, named ? [...(await uploads()), ...(onTheNetwork ? [] : samples())] : []);
      const seconds = await lengthOfSource(request);
      await mustSpend();
      if (live) {
        const started = jobsHere && workspaceId ? await startCounted(live, jobsHere, workspaceId, request, inputs, operationRef ?? crypto.randomUUID(), seconds) : await live.create(request, inputs, operationRef, seconds);
        // Read back now: a result deleted before its cost is asked for would take the job's id with it.
        if (isSharedAccount(user.id)) await keepCustomer(started.id, (await options.generations?.get(started.id).catch(() => null))?.job_id ?? null, request.app, request.customer);
        return { data: started, source: "live" };
      }
      if (onTheNetwork) mustBeAble(request.app);
      const openLimit = options.openLimit ?? OPEN_GENERATIONS_LIMIT;
      if (generationsHere({ open: true }).length >= openLimit) {
        throw new GenerationRefused("too_many_in_progress", `${openLimit} things are being made already. Wait for one to finish, or cancel one that is still waiting.`);
      }
      const credits = quoteCredits(sizedAs(request, seconds), pricing);
      // An account with no allocation at all is the engine's to refuse; one that is short is told the price.
      const allocation = await provider.budgets.getAllocation(accountId);
      if (allocation && balanceInCredits(allocation, pricing) < credits) {
        throw await tooLittle(credits);
      }
      const left = await leftToSpend();
      if (left !== null && credits > left) throw await overLimit(left, credits);
      await latency(240, 480);
      // Looked for again: the same reference may have arrived twice at once.
      const started = startedHere() ?? priced(createStoredGeneration(request, 0, owner, inputs, user.id, mockId, seconds));
      await keepCustomer(started.id, started.id, request.app, request.customer);
      return mock(started);
    },
    async getGeneration(id) {
      const real = live ? await live.get(id) : null;
      if (real) return { data: real, source: "live" };
      if (onTheNetwork) return { data: null, source: "live" };
      await latency(60, 140);
      // A generation is read in the account it was made in.
      const madeIn = generationOwner(id);
      const generation = madeIn !== undefined && isTheirs(madeIn) ? readStoredGeneration(id) : null;
      if (generation?.state === "succeeded") addGenerationToLibrary(generation, madeIn ?? null);
      return mock(generation && priced(generation));
    },

    async listGenerations(filter) {
      if (live) return { data: await live.list(filter), source: "live" };
      await latency(60, 140);
      return mock(generationsHere(filter));
    },
    async cancelGeneration(id) {
      const real = live ? await live.cancel(id) : null;
      if (real || onTheNetwork) return { data: real, source: "live" };
      await latency(80, 160);
      const madeIn = generationOwner(id);
      if (madeIn === undefined || !isTheirs(madeIn)) return mock(null);
      const cancelled = cancelStoredGeneration(id);
      if (cancelled === "started") throw new GenerationRefused("already_started", "It's already being made, so it can't be stopped now.");
      return mock(cancelled && priced(cancelled));
    },
    async quoteGeneration(request) {
      mustOffer(request.app);
      const seconds = await lengthOfSource(request);
      // A guest is told the price too, and that nothing covers it.
      if (network) {
        const [quote, left] = await Promise.all([network.quote(request, seconds), leftToSpend()]);
        return { data: withinLimit(quote, left), source: "live" };
      }
      const credits = quoteCredits(sizedAs(request, seconds), pricing);
      const [allocation, left] = await Promise.all([provider.budgets.getAllocation(accountId), leftToSpend()]);
      return mock(withinLimit({ credits, approximate: false, affordable: !allocation || balanceInCredits(allocation, pricing) >= credits }, left));
    },

    async listConversations() {
      await latency(60, 140);
      return mock(await listStoredConversations(chats));
    },
    async getConversation(id) {
      await latency(60, 140);
      return mock(await readStoredConversation(chats, id));
    },
    async createConversation(input) {
      mustOffer(input.app);
      mustOffer(input.agent_model);
      await mustSpend();
      const agent = await agentFor(input);
      if (!agent.think) await latency(200, 380);
      return { data: await createStoredConversation(chats, input, await attachedUploads(input), agent), source: agent.think ? "live" : "mock" };
    },
    async sendMessage(conversationId, input) {
      mustOffer(input.app);
      mustOffer(input.agent_model);
      await mustSpend();
      const agent = await agentFor(input);
      if (!agent.think) await latency(200, 380);
      return { data: await sendStoredMessage(chats, conversationId, input, await attachedUploads(input), agent), source: agent.think ? "live" : "mock" };
    },
    async extractMemories({ messages, known = [] }) {
      const asking = engineFor("extractMemories");
      if (!asking) {
        // With no key to ask with on the network, nothing is written and nothing is made up.
        if (onTheNetwork) return mustBeAble("chat");
        await latency(300, 600);
        return mock(extractStoredMemories(messages, known));
      }
      const offerings = (await listOfferingsLive(asking)).filter((offering) => offers(offering.app));
      if (!hasLanguageModel(offerings)) throw new NotAvailable("chat", NO_CHAT);
      const { app, model } = await languageModel(offerings);
      const answer = await chatLive(asking, { app, model, messages: extractionMessages(messages, known), max_tokens: EXTRACT_MAX_TOKENS, operation_ref: `memory-${crypto.randomUUID()}` }, keepJob(app));
      return { data: parseDrafts(answer, known), source: "live" };
    },
    async embedTexts(texts) {
      if (resolveSource("embedTexts", env) === "mock") {
        if (texts.length > 0) await latency(40, 90);
        return mock(embedStoredTexts(texts));
      }
      const embedder = (await options.embedder?.()) ?? null;
      // An instance without a model makes no vectors: a device searches by keyword.
      if (!embedder) return { data: { model: null, dimensions: 0, vectors: [] }, source: "live" };
      // Asked for nothing, it says which model would make them.
      if (texts.length === 0) return { data: { model: embedder.model, dimensions: embedder.dimensions, vectors: [] }, source: "live" };
      const made = await embedder.embed(texts);
      if (made.length !== texts.length || made.some((vector) => vector.length !== embedder.dimensions)) throw new Error("The embedding model answered with something other than one vector a text.");
      return { data: { model: embedder.model, dimensions: embedder.dimensions, vectors: made.map(packVector) }, source: "live" };
    },
    async deleteConversation(id) {
      await latency(80, 160);
      return mock(await deleteStoredConversation(chats, id));
    },
    async settleChange(conversationId, messageId, to) {
      return mock(await settleStoredChange(chats, conversationId, messageId, to));
    },

    async listMedia(filter) {
      if (!onTheNetwork) await latency(120, 260);
      // Uploads are the instance's own and kept for real; the rest of the library is still the mock's.
      const kept = (await uploads()).filter((item) => matchesMedia(item, filter));
      if (onTheNetwork) return { data: kept, source: "live" };
      return mock([...kept, ...samples(filter)].sort((a, b) => b.created_at.localeCompare(a.created_at)));
    },
    async shareMedia(id, shared) {
      if (!workspaceId) throw new UnsupportedByProvider(provider.name, "sharing in a workspace");
      // What someone made is theirs to show, and a workspace's own key stands for nobody.
      if (options.viaApiKey) throw new NotAllowed("Only the person who made something can share it.");
      if (mediaAccount && (await media.share(mediaAccount, id, shared))) {
        const kept = (await uploads()).find((entry) => entry.id === id) ?? null;
        return { data: kept, source: onTheNetwork ? "live" : "mock" };
      }
      if (onTheNetwork) return { data: null, source: "live" };
      await latency(80, 160);
      const item = samples().find((entry) => entry.id === id);
      // Something they can't see and something that isn't theirs are answered alike, so an id tells nobody anything.
      if (!item?.mine) return mock(null);
      setShared(id, shared);
      return mock({ ...item, shared });
    },
    async deleteMedia(id) {
      // In a workspace, what someone made is theirs to delete and nobody else's.
      if (workspaceId && !(await uploads()).concat(samples()).some((item) => item.id === id && item.mine)) return mock(false);
      const removed = mediaAccount ? await media.remove(mediaAccount, id) : false;
      if (removed) await options.generations?.deleteMade(id);
      // A file that is gone is no character's picture any more.
      if (removed && kept) await kept.dropPicture(user.id, id);
      if (removed && !kept) dropStoredCharacterPicture(id);
      if (removed || onTheNetwork) return { data: removed, source: onTheNetwork ? "live" : "mock" };
      await latency(80, 160);
      return mock(deleteStoredMedia(id, workspaceId, looking));
    },
    async requestUpload(request) {
      if (!mediaAccount) throw new UploadRefused("account_required", "Sign in to add a file. An API key of a personal account can't add one yet.");
      return mock(await media.requestUpload(mediaAccount, request));
    },
    async completeUpload(id) {
      const file = mediaAccount ? await media.completeUpload(mediaAccount, id) : null;
      return mock(file ? uploaded(file, workspaceId ? user.name : null) : null);
    },
    async getMediaUrl(id) {
      return mock(await media.urlFor(id));
    },

    async listCharacters(filter) {
      if (kept) return { data: await kept.list(viewer, filter, workspaceId), source: "live" };
      await latency(120, 260);
      return mock(listStoredCharacters(filter, casting));
    },
    async getCharacter(slug) {
      if (kept) return { data: await kept.get(viewer, slug, workspaceId), source: "live" };
      await latency(80, 160);
      return mock(readStoredCharacter(slug, casting));
    },
    async createCharacter(input) {
      if (kept) return { data: await kept.create(characterOwner(), input, { held: (await options.charactersHeld?.()) ?? false, workspaceId }), source: "live" };
      await latency(200, 380);
      const { picture_ids: ids = [], rights_confirmed: rights = false, ...words } = input;
      const files = await allowedPictures({ ids, visibility: words.visibility, mature: words.mature, rights, find: (id) => samplePictures.find(user.id, id) });
      return mock(createStoredCharacter(words, user.name, casting, files.map(({ id, url }) => ({ id, url }))));
    },
    async updateCharacter(slug, change) {
      if (kept) return { data: await kept.update(characterOwner(), slug, change, workspaceId), source: "live" };
      await latency(200, 380);
      const before = readStoredCharacter(slug, casting);
      if (!before?.mine) return mock(null);
      const { picture_ids: ids, rights_confirmed: rights = false, ...words } = change;
      if (ids === undefined && words.visibility === undefined && words.mature === undefined) return mock(updateStoredCharacter(slug, words, casting));
      // Read before the change: the mock hands back the character itself, which the change then alters.
      const had = before.pictures.map((picture) => picture.id);
      const files = await allowedPictures({ ids: ids ?? had, visibility: words.visibility ?? before.visibility, mature: words.mature ?? before.mature, rights: rights || had.length > 0, find: (id) => samplePictures.find(user.id, id) });
      const after = updateStoredCharacter(slug, words, casting, files.map(({ id, url }) => ({ id, url })));
      if (after) await Promise.all(had.filter((id) => !files.some((file) => file.id === id)).map((id) => samplePictures.discard(user.id, id)));
      return mock(after);
    },
    async deleteCharacter(slug) {
      if (kept) return { data: await kept.remove(characterOwner(), slug, workspaceId), source: "live" };
      await latency(120, 240);
      const had = readStoredCharacter(slug, casting)?.pictures.map((picture) => picture.id) ?? [];
      const removed = deleteStoredCharacter(slug, casting);
      if (removed) await Promise.all(had.map((id) => samplePictures.discard(user.id, id)));
      return mock(removed);
    },

    async getCreditBalance() {
      // The allocation their jobs are paid from: the workspace's, or their own.
      if (live && engine && options.builderKey) {
        if (await balanceWithheld()) return { data: WITHHELD, source: "live" };
        const allowance = await readAllowance({ url: engine.url, token: options.builderKey });
        const none = { amount: "0", currency: allowance?.available?.currency ?? "USD" };
        // In what people pay here: where a markup is kept back, a dollar at the engine is worth more than one of theirs.
        const paid = (amount: Money): string => (pricing.keptBack ? String(Number((Number(amount.amount) * retailRate(pricing)).toFixed(6))) : amount.amount);
        const { granted, spent, available } = { granted: allowance?.granted ?? none, spent: allowance?.spent ?? none, available: allowance?.available ?? none };
        return { data: { credits: balanceInCredits({ available }, pricing), allowance: { granted: paid(granted), spent: paid(spent), available: paid(available), currency: available.currency } }, source: "live" };
      }
      await latency(80, 160);
      return mock(await balance());
    },
    async getAccount() {
      if (options.sales || sellsForReal) {
        const limits = options.sales && !(await companyPays()) ? await options.sales.limits().catch(() => null) : null;
        const packs = limits ? CARD_PACKS_USD.filter((price) => price >= Number(limits.min.amount) && price <= Number(limits.max.amount)) : [];
        return {
          data: {
            plan: null,
            plans: [],
            packs: packs.map((price): CreditPack => ({ id: `card_${price}`, credits: price * pricing.creditsPerUsd, price: { amount: price.toFixed(2), currency: "USD" }, popular: false, active: true })),
            top_up: limits ? { min: limits.min, max: limits.max, credits_per_usd: pricing.creditsPerUsd } : null,
            by_card: limits ? { test: limits.test } : null,
            provider: { id: sellsForReal ? "batteries" : provider.id, name: sellsForReal ? "Clearinghouse Batteries" : provider.name, features: { ...provider.features, plans: false, allowances: false, credit_packs: limits !== null, custom_top_up: limits !== null } },
          },
          source: sellsForReal ? "live" : "mock",
        };
      }
      await latency(120, 240);
      const [plan, plans, packs, range] = await Promise.all([
        provider.plans.getUserPlan(accountId),
        provider.plans.listPlans(),
        provider.plans.listCreditPacks(),
        provider.plans.getTopUpRange(),
      ]);
      return mock({
        plan,
        plans: plans.filter((entry) => entry.active),
        packs: packs.filter((entry) => entry.active),
        top_up: provider.features.custom_top_up && range.enabled ? { min: range.min, max: range.max, credits_per_usd: pricing.creditsPerUsd } : null,
        provider: { id: provider.id, name: provider.name, features: provider.features },
      });
    },
    async startPurchase({ amount, returnPath, operationRef }) {
      await mustBuy();
      const { sales } = options;
      if (!sales) throw new Error("Credits aren't sold by card here.");
      const allowance = sellsForReal ? await readAllowance({ url: engine!.url, token: options.builderKey ?? "" }) : null;
      if (sellsForReal && (!options.builderKey || !allowance || allowance.status === "paused" || allowance.status === "revoked")) throw new Error("Your account can't take credits right now. Nothing was charged. Ask whoever runs this for help.");
      const site = await options.origin?.();
      if (!site) throw new Error(NO_SALE);
      const back = returnPath.startsWith("/") ? new URL(returnPath, site) : null;
      // Someone who has just paid is only ever sent back to this instance.
      if (!back || back.origin !== new URL(site).origin) throw new Error("return_path has to be a page of this instance, such as /settings/plan.");
      const value = Number(amount.amount);
      const { min, max } = await sales.limits().catch(() => {
        throw new Error(NO_SALE);
      });
      if (amount.currency !== min.currency || !(value >= Number(min.amount) && value <= Number(max.amount))) throw new Error(`Choose an amount from ${dollarWords(Number(min.amount))} to ${dollarWords(Number(max.amount))}.`);
      const credits = creditsPaidFor(value);
      try {
        const page = await sales.start({
          amount,
          returnUrl: back.href,
          requestRef: operationRef,
          customer: { account_id: accountId, adds: { amount: wholesaleOf(credits, pricing), currency: "USD" }, label: `${credits.toLocaleString("en-US")} credits` },
        });
        return { data: page, source: sellsForReal ? "live" : "mock" };
      } catch (error) {
        const code = error instanceof CardPaymentsError ? error.code : null;
        console.error(`[sales] a payment page didn't open: ${error instanceof Error ? error.message : "unknown"}`);
        throw new Error(code === "not_covered" ? "That many credits aren't on sale right now. Nothing was charged. Try a smaller amount, or come back later." : NO_SALE);
      }
    },
    async getPurchase(id) {
      const payment = options.sales ? await options.sales.read(id) : null;
      const own = payment?.account_id === accountId ? payment : null;
      return { data: own ? { id: own.id, state: own.state, amount: own.amount, credits: creditsPaidFor(Number(own.amount.amount)) } : null, source: sellsForReal ? "live" : "mock" };
    },
    async buyCreditPack(packId, operationRef) {
      paidForByCard();
      await mustBuy();
      await latency(400, 700);
      const pack = (await provider.plans.listCreditPacks()).find((entry) => entry.id === packId && entry.active);
      if (!pack) throw new Error("That credit pack is no longer offered.");
      // A credit pack is a one-off top-up of the account's allocation.
      await provider.budgets.topUpAllocation(accountId, {
        amount: (pack.credits / pricing.creditsPerUsd).toFixed(2),
        currency: pack.price.currency,
      }, operationRef);
      return mock(await balance());
    },
    async buyCredits(amount, operationRef) {
      paidForByCard();
      await mustBuy();
      await latency(400, 700);
      if (!provider.features.custom_top_up) throw new UnsupportedByProvider(provider.name, "top-ups of the user's own amount");
      const [range, packs] = await Promise.all([provider.plans.getTopUpRange(), provider.plans.listCreditPacks()]);
      const value = Number(amount.amount);
      if (!range.enabled) throw new Error("Top-ups of your own amount aren't offered here.");
      if (!(value >= Number(range.min.amount) && value <= Number(range.max.amount))) {
        throw new Error(`Choose an amount from ${range.min.amount} to ${range.max.amount} ${range.min.currency}.`);
      }
      // Like a pack, a one-off top-up of the user's allocation, at the rate of the largest pack it reaches.
      const credits = topUpCredits(value, packs, pricing.creditsPerUsd);
      await provider.budgets.topUpAllocation(accountId, { amount: (credits / pricing.creditsPerUsd).toFixed(2), currency: amount.currency }, operationRef);
      return mock(await balance());
    },
    async changePlan(planId) {
      await mustBuy();
      await latency(400, 700);
      return mock(await provider.plans.assignPlan(accountId, planId));
    },
    async getCustomerCosts(between) {
      return { data: (await customerJobs?.costs({ ...between, accountId: user.id })) ?? { customers: [], since: null }, source: customersFrom };
    },
    async forgetCustomer(customer) {
      return { data: (await customerJobs?.forget(user.id, customer)) ?? 0, source: customersFrom };
    },
    async getUsage() {
      const spender = engineFor("getUsage");
      const everyones = !workspaceId || can(await role(), "view_all_usage");
      if (jobsHere && workspaceId && !everyones) return { data: await jobsHere.usageOf(workspaceId, user.id, creditsPerUsd, USAGE_ENTRIES), source: "live" };
      if (spender) return { data: await readOwnUsage(spender, accountId, pricing, USAGE_ENTRIES), source: "live" };
      await latency(160, 320);
      // In a workspace, a member sees what they used themselves; owners and admins see all of it.
      const filter = { userId: accountId, pricing, ...(everyones ? {} : { memberId: user.id }) };
      const [summary, entries] = await Promise.all([provider.usage.getUsageSummary(filter), provider.usage.listUsage({ ...filter, limit: USAGE_ENTRIES })]);
      return mock({ summary, entries });
    },
    async listJobs(limit = 50, before) {
      const most = Math.min(Math.max(1, Math.floor(limit) || 1), OWN_JOBS_MAX);
      if (resolveSource("listJobs", env) === "live" && engine && options.builderKey) {
        const all = await listOwnJobs({ url: engine.url, token: options.builderKey }, most, before);
        if (!jobsHere || can(await role(), "view_all_usage")) return { data: all, source: "live" };
        // The engine lists what the workspace paid for. A member is shown what they started.
        const own = await jobsHere.startedBy(user.id, all.map(({ id }) => id));
        return { data: all.filter(({ id }) => own.has(id)), source: "live" };
      }
      await latency(120, 260);
      return mock(mockJobs(200).filter((job) => job.actor_id === accountId && (!before || Date.parse(job.created_at) < Date.parse(before))).slice(0, most).map((job) => ownJob(job, mockJobDetail(job.id).cost)));
    },

    async listApiKeys() {
      await allow("manage_keys");
      if (keys) {
        const { userId, workspaceId: place } = await keyPlace();
        return { data: await namedKeys(await keys.list(userId, place)), source: "live" };
      }
      await latency(100, 200);
      return mock(await listStoredKeys(workspaceId, user.id));
    },
    async getKeyRules() {
      if (keys) return { data: await keys.rules(), source: "live" };
      await latency(60, 120);
      return mock(await storedKeyRules());
    },
    async createApiKey(label, limits = {}) {
      await allow("manage_keys");
      if (keys) {
        const made = await keys.create({ ...(await keyPlace()), label, ...limits, held: (await options.apiKeysHeld?.()) ?? false });
        return { data: (await namedKeys([made]))[0]!, source: "live" };
      }
      await latency(250, 450);
      return mock(await createStoredKey(label, owner, user.id, limits));
    },
    async changeApiKey(id, change) {
      await allow("manage_keys");
      if (keys) {
        const { userId, workspaceId: place } = await keyPlace();
        return { data: await namedKey(await keys.change(userId, id, change, place)), source: "live" };
      }
      await latency(150, 300);
      return mock(await changeStoredKey(id, workspaceId, user.id, change));
    },
    async replaceApiKey(id, keepOld) {
      await allow("manage_keys");
      if (keys) {
        const { userId, workspaceId: place } = await keyPlace();
        return { data: await namedKey(await keys.replace(userId, id, keepOld, place)), source: "live" };
      }
      await latency(250, 450);
      return mock(await replaceStoredKey(id, workspaceId, user.id, keepOld));
    },
    async revokeApiKey(id) {
      await allow("manage_keys");
      if (keys) {
        const { userId, workspaceId: place } = await keyPlace();
        return { data: await namedKey(await keys.revoke(userId, id, place)), source: "live" };
      }
      await latency(200, 350);
      return mock(await revokeStoredKey(id, workspaceId, user.id));
    },

    async verifyApiKey(secret) {
      // Mock-only instances accept one documented key, so tests, CI and development builds of the native
      // apps can call the API without a sign-in. It is refused whenever the instance isn't mock-only.
      if (isMockOnly(env) && secret === MOCK_ONLY_DEMO_KEY) {
        return mock({ id: "key_mock_only_demo", label: "Mock-only demo key", prefix: MOCK_ONLY_DEMO_KEY.slice(0, 8), created_at: "2026-11-19T00:00:00Z", last_used_at: null, status: "active", revoked_by: null, created_by: null, workspace_id: null, user_id: null, spending: null, expires_at: null, models: null, replaced_until: null, ends_by: null, first_call: null });
      }
      if (keys) {
        const key = await keys.verify(secret);
        return { data: key && { ...key, user_id: key.workspace_id === key.user_id ? null : key.user_id }, source: "live" };
      }
      const shared = await mockSharedKeys().verify(secret);
      return mock((await verifyStoredKey(secret)) ?? (shared && { ...shared, workspace_id: null }));
    },

    async deleteAccount() {
      await latency(300, 500);
      // The workspaces that were only theirs go with them.
      const gone = await provider.identity.deleteUser(user.id);
      // So does what they never shared. What they shared in a workspace that stays is the workspace's.
      if (options.user) {
        const { left } = await media.forget(user.id, gone);
        await options.generations?.forget(user.id, gone, left);
        await kept?.forget(user.id, gone);
        await chats.store.forget(user.id, gone);
        for (const id of gone) await keys?.forget(id);
        await (keptPreferences ?? storedPreferences).forget(user.id);
      }
      return mock(true);
    },
    async getPreferences() {
      if (keptPreferences) return { data: await keptPreferences.get(user.id), source: "live" };
      await latency(60, 120);
      return mock(await storedPreferences.get(user.id));
    },
    async updatePreferences(patch) {
      if (keptPreferences) return { data: await keptPreferences.update(user.id, patch), source: "live" };
      await latency(120, 240);
      return mock(await storedPreferences.update(user.id, patch));
    },

    async analyseVideo({ source, question }) {
      mayRunAny();
      if (onTheNetwork) throw new NotAvailable("video-understanding", "Nothing on the network can watch a video yet.");
      await latency(900, 1600);
      return mock(analyseStoredVideo(source, question));
    },

    async listLiveLooks() {
      await latency(80, 160);
      return mock(listStoredLooks());
    },
    async saveLiveLook({ name, prompt }) {
      await latency(160, 300);
      return mock(saveStoredLook(name, prompt));
    },
    async listLiveDestinations() {
      await latency(80, 160);
      return mock(listStoredDestinations());
    },
    async addLiveDestination(input) {
      await latency(200, 360);
      return mock(addStoredDestination(input));
    },
    async removeLiveDestination(id) {
      await latency(120, 240);
      return mock(removeStoredDestination(id));
    },
    async startLiveSession(input) {
      mustOffer(input.app);
      await mustSpend();
      await latency(700, 1200);
      return mock(startStoredSession(input));
    },
    async updateLiveSession(id, prompt) {
      await latency(120, 260);
      return mock(updateStoredSessionPrompt(id, prompt));
    },
    async stopLiveSession(id) {
      await latency(300, 500);
      const stopped = stopStoredSession(id);
      if (stopped?.recording) addMediaToLibrary(stopped.recording, owner);
      return mock(stopped?.session ?? null);
    },

    async getLiveHealth(id) {
      return mock(readStoredSessionHealth(id));
    },

    async startCall(characterSlug, mode) {
      mayRunAny();
      await mustSpend();
      await latency(900, 1500);
      return mock(startStoredCall(characterSlug, mode));
    },
    async endCall(id) {
      await latency(120, 240);
      return mock(endStoredCall(id));
    },

  };
}
