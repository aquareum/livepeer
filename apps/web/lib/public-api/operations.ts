import type { Statement, StatementMonth, KnownActor as EngineActor, SpendStanding, NewOperatorInvitation, OperatorAction, OperatorRole, OperatorTeam, TeamOperator, AccountList, Accounts, AgentModelEntry, ApiClient, AppModel, InstanceOwner, Money, Offering, BrowserSession, HeldSignInMethods, ConnectedAgent, ChatAvailability, EngineHealth, CapabilityLabel, CatalogueModel, Character, Preferences, PrivacyDescription, DeviceSession, HistoryEntry, NewAccounts, NewAccountsStart, StudioMedium, DeviceToken, EngineJob, InstanceDescription, OfferedCapability, OperatorAlertKind, OperatorAlerts, OperatorAttention, OperatorClient, OperatorStatus, ServiceAlert, AgentFinding, AgentJobClaim, AgentProposal, AgentPermission, TeamAgent, TeamAgentKeyDays, JobCancellation, NewTeamAgent, TeamAlertKind, TrustedApp, SpendingLimits, FirstCall } from "@livepeer/api-client";
// Only its lengths, from a file with nothing else to load: this file is also read by the phones' code generator.
import { generationRequestFrom } from "@livepeer/api-client/generation-request";
import { VIDEO_RESOLUTIONS, takenBy } from "@livepeer/config/session-apps";
import { CHARACTER_LIMITS, MAX_PICTURES } from "@livepeer/api-client/characters";
import { CUSTOMER_ID, isSharedAccount } from "@livepeer/api-client/shared-account";
import { MAX_SPENDING_LIMIT } from "@livepeer/api-client/spending";
import { PersonInvitationRefused } from "@livepeer/api-client/person-invitations";
import { PERMISSIONS, PERMISSION_KINDS, PROPOSALS, AGENT_CHANGES, isPermission } from "@livepeer/api-client/proposals";
import { PREFERENCE_ASPECTS, PREFERENCE_DURATIONS, PreferenceRefused, preferencesPatch } from "@livepeer/api-client/preferences";
import { MEMORY_LIMITS, MemoryLimited, MemoryRefused, memoriesFrom, memoryWindow, textsToEmbed } from "@livepeer/api-client/memory";

// The extension is for the phones' generator, which runs this file in Node as it is.
import { REPORT_REASONS, fileReport, reportableReply, reportableResult, waitingReports, wordsOf, type ReportDesk } from "../moderation/filing.ts";
import type { Moderation } from "../moderation/moderation";
import type { ReportSender, ResultReports } from "../moderation/results";
import type { AuditLog } from "../operator-devices/audit";
import type { OperatorDeviceSessions, PhoneAlertState } from "../operator-devices/sessions";
import type { Passkey as ConsolePasskey } from "../passkeys/passkeys";
import type { OperatorDeviceRecord } from "../operator-devices/store";
import { SIGN_IN_AGAIN, needsRecentSignIn } from "../auth/fresh.ts";
import { ACTIVITY_KINDS_READ, operationsOf } from "../operator/activity-words.ts";
import { ownerPays } from "./dollars.ts";

type Schema = Record<string, unknown>;

/** The parts of the interface a capability can be offered in. */
export const CAPABILITY_PLACES = ["chat", "create", "live", "library"] as const;
export type CapabilityPlace = (typeof CAPABILITY_PLACES)[number];

/** A signed-in person: through a browser session, a device session from the native apps, or an app the owner runs. */
export interface Account {
  user: { id: string; name: string; email: string | null };
  /** Whether the provider marks them as an operator. It says what to offer; it grants nothing by itself. */
  role: "user" | "operator";
  /** The device session making the request, when it comes from an app. */
  deviceId: string | null;
  /** The browser session making the request, or that they signed in to the owner's app from, when it comes from the web. */
  browserId?: string | null;
}

/** How a caller proved who they are. */
export type Via = "guest" | "operator_token" | "browser" | "api_key" | "agent" | "app" | "device" | "operator_device" | "team_agent";

/** The instance's device sessions, as the operations use them. */
export interface DeviceAccess {
  redeemCode(input: { code: string; verifier: string; deviceName: string; platform: "ios" | "android" }): Promise<DeviceToken | null>;
  list(userId: string, currentId: string | null): Promise<DeviceSession[]>;
  /** Points a device session at a workspace, or at the one the person starts in with null. */
  setWorkspace(id: string, workspaceId: string | null): Promise<boolean>;
  revoke(userId: string, id: string): Promise<boolean>;
  /** Ends every device session a user has. */
  revokeAll(userId: string): Promise<number>;
}

/** The instance's browser sessions, as the operations use them. */
export interface BrowserAccess {
  list(userId: string, currentId: string | null): Promise<BrowserSession[]>;
  revoke(userId: string, id: string): Promise<boolean>;
  /** Ends every browser session a person has but the one named. */
  revokeOthers(userId: string, currentId: string | null): Promise<number>;
  /** Ends every browser session a person has. */
  endAll(userId: string): Promise<number>;
}

/** How people sign in, as the identity provider keeps it. */
export interface SignInMethodAccess {
  of(userId: string): Promise<HeldSignInMethods>;
}

/** An agent someone signed in to, and the most it may spend in a month and in a day. */
export interface CallingAgent extends SpendingLimits {
  id: string;
  /** Livepeer's own Studio, the one app that manages API keys (`isStudio`). */
  studio?: boolean;
}

/** Whether the person in a session has confirmed it is them lately (`lib/agents/confirmation.ts`). */
export interface ConfirmationAccess {
  /** Until when that holds, or null when it doesn't. */
  until(sessionId: string): Promise<string | null>;
  /** Who a code from the confirmation page is about, and when they signed in. Null for one that isn't valid. */
  read(code: string, verifier: string): { userId: string; at: number } | null;
  note(sessionId: string, at: number): Promise<void>;
}

/** A person's API key, with the same. A shared key has a budget of its own instead, and isn't one of these. */
export type CallingKey = CallingAgent;

/** The apps an owner trusts, as the operations change them. Each change is written to the audit log. */
export interface TrustedAppAccess {
  list(): Promise<TrustedApp[]>;
  add(actor: { userId: string; name: string }, input: { name: string; redirectUri: string }): Promise<TrustedApp>;
  remove(actor: { userId: string; name: string }, id: string): Promise<boolean>;
}

/** A change an agent on the team proposes, before it is put in words. */
export type ProposedChange = Pick<AgentProposal, "change" | "target" | "amount">;

/** What the team's agents found, as the operations read, post, close and carry it out. */
export interface AgentFindingAccess {
  /** Newest first. */
  list(which?: "open" | "closed"): Promise<AgentFinding[]>;
  /** With the change it proposes, if it does. `client` only reads: it checks that there is something to change. Null when the agent is no longer on the team. */
  post(agentId: string, input: { title: string; detail: string }, asked?: { change: unknown; target: unknown; amount: unknown; client: OperatorClient }): Promise<AgentFinding | null>;
  /** Puts a change to the team for someone on it whose role doesn't allow it. `detail` is how they asked, and `id` its own. Callers must have found what it is made to. */
  request(actor: { userId: string; name: string }, change: ProposedChange, detail: string, id: string): Promise<AgentFinding>;
  find(id: string): Promise<AgentFinding | null>;
  /** Carries out what a finding proposes, once, with the client of whoever approved it. Callers must have checked that they may make the change themselves. */
  approve(actor: { userId: string; name: string }, id: string, client: OperatorClient): Promise<{ ok: true; finding: AgentFinding } | { ok: false; error: string }>;
  /** Marks one as done, which declines what it proposes. Null when there is no such finding. One that is closed already stays as it was. */
  close(actor: { userId: string; name: string }, id: string): Promise<AgentFinding | null>;
}

/** The jobs the team's agents are looking into, as the operations read, take and let go of them. */
export interface JobClaimAccess {
  /** The ones that hold now, newest first. */
  list(): Promise<AgentJobClaim[]>;
  /** Takes a job for a while, or for longer when this agent has it already. Null when the agent is no longer on the team. */
  claim(agentId: string, jobId: string): Promise<AgentJobClaim | null>;
  /** Whether this agent had it. */
  release(agentId: string, jobId: string): Promise<boolean>;
}

/** Cancelling a stuck job for an agent on the team, within its limit. */
export interface JobCancelAccess {
  /** Throws `CancelRefused` when the agent may not cancel this one now. Null when the agent is no longer on the team. */
  cancel(agentId: string, job: EngineJob): Promise<JobCancellation | null>;
}

/** What was wrong with the service, and when. Nothing here is closed by hand: it ends once it is right again. */
export interface ServiceAlertAccess {
  /** Newest first. */
  list(which?: "open" | "ended"): Promise<ServiceAlert[]>;
}

/** The agents on the team, as the operations change them. Each change is written to the audit log. */
export interface TeamAgentAccess {
  list(): Promise<TeamAgent[]>;
  /** `days` is how long its key works, as below. */
  add(actor: { userId: string; name: string }, name: string, days: TeamAgentKeyDays): Promise<NewTeamAgent>;
  /** Null when there is no such agent, as for the three below. */
  setPaused(actor: { userId: string; name: string }, id: string, paused: boolean): Promise<TeamAgent | null>;
  /** Sets what it may do about the kinds of change given. The others stay as they are. */
  setPermissions(actor: { userId: string; name: string }, id: string, permissions: AgentPermission[]): Promise<TeamAgent | null>;
  replaceKey(actor: { userId: string; name: string }, id: string, days: TeamAgentKeyDays): Promise<NewTeamAgent | null>;
  remove(actor: { userId: string; name: string }, id: string): Promise<boolean>;
  /** Notes that one asked for something it may not use, for the team page to show. */
  noteRefused(id: string, operation: string): Promise<void>;
}

/** The agents people connected by signing in, as the operations use them. */
export interface AgentAccess {
  list(userId: string): Promise<ConnectedAgent[]>;
  revoke(userId: string, id: string): Promise<boolean>;
  /** Sets the most one may spend in a month, or null for no limit. Null when the person has no such agent. */
  setLimit(userId: string, id: string, change: { limitCredits?: number | null; dailyLimitCredits?: number | null }): Promise<ConnectedAgent | null>;
  /** Stops a suspended person's agents (`held`), or lets them work again. */
  hold(userId: string, held: boolean): Promise<void>;
  /** Points an owner's own app at a workspace, or at the one the person starts in with null. */
  setWorkspace(id: string, workspaceId: string | null): Promise<boolean>;
  /** Disconnects every agent a person has. */
  endAll(userId: string): Promise<number>;
}

/** What an alert needs of something an agent on the team posted. */
export type PostedFinding = Pick<AgentFinding, "agent" | "by" | "title" | "proposal">;

/** The instance's alerts to operators' phones, as the operations use them. */
export interface AlertsAccess {
  /** Whether the instance can send to a platform at all: it holds that platform's push credentials. */
  offered(platform: "ios" | "android"): Promise<boolean>;
  /** Whether a push token looks like one of that platform's. */
  accepts(platform: "ios" | "android", pushToken: string): boolean;
  /** A new report was filed, and this many are waiting now. The team is told without holding up the answer. */
  reportFiled(waiting: number): void;
  /** A phone was enrolled for the console. The other phones are told without holding up the answer. */
  phoneAdded(sessionId: string): void;
  /** An agent on the team posted something it found. The team is told by email and through the webhook, without holding up the answer. */
  agentFound(finding: PostedFinding): void;
  /** Sends one phone a test. */
  test(session: OperatorDeviceRecord): Promise<"sent" | "off" | "limited" | "not_delivered">;
}

/** The team that runs the instance, as the operations change it. Each change is written to the audit log. */
export interface TeamAccess {
  view(role: OperatorRole): Promise<OperatorTeam>;
  roleOf(userId: string): Promise<OperatorRole | null>;
  invite(actor: { userId: string; name: string }, role: OperatorRole): Promise<NewOperatorInvitation>;
  revokeInvitation(actor: { userId: string; name: string }, id: string): Promise<boolean>;
  add(actor: { userId: string; name: string }, person: { userId: string; name: string; email: string | null }, role: OperatorRole): Promise<TeamOperator>;
  setRole(actor: { userId: string; name: string }, userId: string, role: OperatorRole): Promise<"done" | "missing" | "last_owner" | "from_provider">;
  takeRole(actor: { userId: string; name: string }, userId: string): Promise<"done" | "missing" | "last_owner" | "from_provider">;
  remove(actor: { userId: string; name: string }, userId: string): Promise<"done" | "missing" | "last_owner" | "from_provider">;
}

/** A key made in the last day, and what is known of its first call. */
export interface NewKey {
  id: string;
  firstCall: FirstCall | null;
}

export interface Context {
  /** How the caller authenticated. An operator device is held to the phone rules in `runOperation`. */
  via: Via;
  client: ApiClient;
  /** Present for callers with the operator role. */
  operator: OperatorClient | null;
  /** What the caller may do in the console: their role on the team. Null with `operator`. */
  operatorRole: OperatorRole | null;
  /** Whether the caller's role on the team allows a change. False for anyone who isn't an operator. */
  can: (action: OperatorAction) => boolean;
  /** Who is signed in. API keys, the operator token and guests have no account. */
  account: Account | null;
  /** A browser whose sign-in is too old for a change that asks for a recent one (`mayChange`). Reads are served as ever. */
  signInStale?: boolean;
  browsers: BrowserAccess;
  confirmation: ConfirmationAccess;
  agents: AgentAccess;
  trustedApps: TrustedAppAccess;
  /** The agent, or the owner's own app, that is calling, when one is. */
  agent: CallingAgent | null;
  /** The API key that is calling, where it is a person's or a workspace's own. */
  key?: CallingKey | null;
  /** The API key that is calling, while what it is first used for is noted (`first-call.ts`). */
  newKey?: NewKey | null;
  /** The agent on the team that is calling, when one is. It is held to `TEAM_AGENT_READS` in `runOperation`. */
  teamAgent?: { id: string; name: string; permissions: AgentPermission[] };
  teamAgents: TeamAgentAccess;
  jobClaims: JobClaimAccess;
  jobCancels: JobCancelAccess;
  findings: AgentFindingAccess;
  serviceAlerts: ServiceAlertAccess;
  devices: DeviceAccess;
  /** The operator device session making the request, when it comes from the console on a phone. */
  operatorDevice: OperatorDeviceRecord | null;
  /** The instance's operator device sessions. */
  operatorDevices: OperatorDeviceSessions;
  signInMethods: SignInMethodAccess;
  /** The passkeys the caller confirms console changes with, at this address. */
  passkeys: { list(userId: string): Promise<ConsolePasskey[]>; remove(userId: string, id: string): Promise<boolean>; forget(userId: string): Promise<void> };
  /** The record of what operators' phones did and were refused. */
  audit: AuditLog;
  /** Alerts to operators' phones. */
  alerts: AlertsAccess;
  /** The people who run the instance, and the invitations to join them. */
  team: TeamAccess;
  /** Reports, blocks and characters taken down. */
  moderation: Moderation;
  /** Who a report from this caller is from. Null for one who makes nothing here: a guest, or the instance's own token. */
  sender: ReportSender | null;
  /** Reports of what people made here. */
  results: ResultReports;
  /** A role on the team in words: its name and what it allows, as the console says them. */
  describeRole: (role: OperatorRole) => { name: string; can: string };
  /** The engine's accounts with their people's names from sign-in, narrowed by a search of names, emails, labels and ids. */
  nameActors: (actors: ReadonlyArray<EngineActor>, query: string) => Promise<EngineActor[]>;
  /** What a new person's account starts with, and whether this instance gives keys out at all. */
  newAccounts: () => Promise<{ start: NewAccounts | null; live: boolean }>;
  /** What the instance has left to pay the network with. Null when it can't be read. */
  funds: () => Promise<SpendStanding | null>;
  /** Forgets the engine key the instance keeps for a person, revoking it on the engine where it can. */
  forgetBuilderKey: (userId: string) => Promise<void>;
  /** Stops a suspended person's API keys (`held`), or lets them work again. */
  holdApiKeys: (userId: string, held: boolean) => Promise<void>;
  /** Hides what a suspended person shared from everyone else (`held`), or shows it again. */
  holdCharacters: (userId: string, held: boolean) => Promise<void>;
  /** The names behind some people's ids, read from sign-in for an operator and never kept. */
  namesOf: (ids: string[]) => Promise<Map<string, string>>;
  /** What was added, spent and left each month. */
  statements: {
    list(client: OperatorClient, months?: number): Promise<{ data: StatementMonth[]; earlier: boolean }>;
    /** Null for what isn't a month there has been. */
    read(client: OperatorClient, month: string): Promise<{ data: Statement } | null>;
  };
  /** Deletes every API key a person made. */
  forgetApiKeys: (userId: string) => Promise<void>;
  /** Forgets which invitation a person came through. */
  forgetInvitation: (userId: string) => Promise<void>;
  /** This instance, as it describes itself to clients. */
  instance: InstanceDescription;
  /** The capabilities the instance offers in one part of the interface. */
  offeredIn: (place: CapabilityPlace) => Promise<Offering[]>;
  /** Everything on offer, as the Models page lists it. */
  catalogue: () => Promise<CatalogueModel[]>;
  /** The model behind each capability on offer, where its runners say. */
  models: () => Promise<AppModel[]>;
  /** Whether the caller is shown what is for adults only: on the web, where the instance offers it and they confirmed their age and asked for it. */
  adultShown: () => Promise<boolean>;
  /** Who runs the instance, for someone to ask. */
  owners: () => Promise<InstanceOwner[]>;
  /** The readable name of each capability on offer, as the interface shows it. */
  labels: () => Promise<CapabilityLabel[]>;
  /** The agent's model menu, as the interface shows it. */
  agentModelMenu: () => Promise<AgentModelEntry[]>;
  /** Whether the agent has a language model to answer with right now. */
  chatAvailability: () => Promise<ChatAvailability>;
  /** The studio's mediums and modes, as the interface shows them. */
  studioMediums: () => Promise<StudioMedium[]>;
  /** Who can see a job on this instance, in the words every surface uses. */
  privacy: () => Promise<PrivacyDescription>;
}

/**
 * The exported API client type an operation answers with, or a one-element list for an array of it.
 * The OpenAPI document and the native clients' models are generated from these names.
 */
export type Output = string | [string];

export interface Operation {
  /** Tool name over MCP. */
  name: string;
  description: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** REST path under /api/v1; `{name}` segments become inputs. */
  path: string;
  input: Schema;
  /** What it answers with. Operator operations a phone can't call may leave it out; they are not in the generated clients. */
  output?: Output;
  operator?: boolean;
  /**
   * Whether an operator's phone may call this operator operation: "read" needs an unlocked session, "confirm"
   * needs its own proof every time. No mark means web only, so an operation added later is refused on phones
   * until someone decides otherwise.
   */
  mobile?: "read" | "confirm";
  /**
   * For an operator operation that changes something: what the caller's role on the team must allow, checked
   * in `runOperation`. "self" is a change to the caller's own place (their phone, their alerts), which any
   * role may make. A read leaves it out, unless not every role may see what it answers. A test fails if a change has none.
   */
  needs?: OperatorAction | "self";
  /** Whether a change asked with this input can't be undone, so it asks for a recent sign-in even where others of its kind don't (`needsRecentSignIn`). */
  lasting?: (input: Record<string, unknown>) => boolean;
  /** Answers without a caller, as the instance's default account: what a guest can see on the web. */
  public?: boolean;
  /** Left out of the MCP server: sign-in plumbing for the native apps, which agents have no use for. */
  mcp?: false;
  /** Refused, and not offered as a tool, where the instance has characters switched off (`runOperation`). */
  characters?: true;
  /**
   * About plans, which an instance whose owner pays doesn't have. There it isn't offered as a tool, and it is
   * "refused" (`runOperation`) or, where the phone apps read it, answers with "none".
   */
  plans?: "refused" | "none";
  /** Costs money, and how much is known only afterwards. An agent with a spending limit is refused it (`lib/agents/spending.ts`). */
  unpriced?: true;
  run: (context: Context, input: Record<string, unknown>) => Promise<unknown>;
}

const REFUSED: Record<string, number> = { too_large: 413, unsupported_type: 415, not_received: 409, uploads_unavailable: 503, account_required: 403 };

/**
 * A refused file as the API answers it: too large is 413, the wrong kind 415, not arrived 409, 403 for a
 * caller with no library of their own, and 503 when the instance has nowhere to keep files. The refusal is told by its name, not its class: this file is also
 * read by the client generator, which imports only types.
 */
const NOT_STARTED: Record<string, number> = { insufficient_credits: 402, account_paused: 403, not_yours: 403, too_many_in_progress: 429, busy: 503, already_started: 409, operation_ref_conflict: 409 };

/**
 * A generation the API client refused, as an answer a client can act on by its code: an input it can't use,
 * a balance that doesn't cover it (402), too many already in flight (429), a cancel that came too late or a
 * reference used for something else (409).
 */
function generationError(cause: unknown): unknown {
  if (!(cause instanceof Error) || (cause.name !== "InputRefused" && cause.name !== "GenerationRefused")) return cause;
  const code = (cause as Error & { code?: string }).code;
  if (cause.name === "GenerationRefused") return new ApiError(NOT_STARTED[code ?? ""] ?? 400, cause.message, code);
  return new ApiError(code === "input_not_found" ? 404 : 400, cause.message, code);
}

function uploadError(cause: unknown): unknown {
  if (cause instanceof Error && cause.name === "StorageUnavailable") return new ApiError(503, "Storage isn't answering. Try again in a moment.", "uploads_unavailable");
  if (!(cause instanceof Error) || cause.name !== "UploadRefused") return cause;
  const code = (cause as Error & { code?: string }).code;
  return new ApiError(REFUSED[code ?? ""] ?? 400, cause.message, code);
}

const object = (properties: Schema, required: string[] = []): Schema => ({ type: "object", properties, required, additionalProperties: false });
/** The most a spending limit can be, in credits: what its column holds, with room to add to. */
export const MAX_AGENT_LIMIT = MAX_SPENDING_LIMIT;
const text = (description: string): Schema => ({ type: "string", description });
const str = (input: Record<string, unknown>, key: string): string => String(input[key] ?? "");
/** How a caller names one addition of money: what `isOperationRef` takes, as a pattern the schema can carry. */
const OPERATION_REF = "^[\\x21-\\x7e]{1,200}$";
/** The reference a caller sent, or none. A null is none: a client may send one for a field it leaves empty. */
const operationRefIn = (input: Record<string, unknown>): string | undefined => {
  const ref = input.operation_ref ?? undefined;
  if (ref !== undefined && (typeof ref !== "string" || !new RegExp(OPERATION_REF).test(ref))) throw new ApiError(400, "operation_ref is 1 to 200 printable characters without spaces.");
  return ref;
};
/** What every report says, whatever it is about. */
const REPORT_WORDS: Schema = { reason: { enum: [...REPORT_REASONS] }, note: { type: "string", maxLength: 500, description: "Anything to add, in your own words" } };
const reportWords = (input: Record<string, unknown>) => {
  const words = wordsOf(input.reason, input.note);
  if (!words) throw new ApiError(400, `reason is one of ${REPORT_REASONS.join(", ")}.`);
  return words;
};
const END_USER: Schema = { type: "string", maxLength: 128, description: "With an API key: your own id for whichever of your users reported it, so that two of them count as two reports. An id, not a name or an email: the people who run the instance see it" };
const CUSTOMER: Schema = { type: "string", minLength: 1, maxLength: 128, description: "With a shared key: your own id for whichever of your customers this is for, so that what each one costs can be told apart. No spaces. An id, not a name or an email: the people who run the instance see it" };
/** Who a shared key's request is for. Refused before anything starts when it can't be kept as asked. */
function customerIn(context: Pick<Context, "sender">, input: Record<string, unknown>): string | undefined {
  if (input.customer === undefined || input.customer === null || input.customer === "") return undefined;
  if (!context.sender || !isSharedAccount(context.sender.id)) throw new ApiError(400, "Only a shared key has customers. Leave out customer, or use a shared key. Nothing was started.", "shared_key_required");
  return customerNamed(input.customer);
}
function customerNamed(value: unknown): string {
  if (typeof value !== "string" || !CUSTOMER_ID.test(value)) throw new ApiError(400, "customer is your own id for one, 1 to 128 printable characters without spaces. Nothing was started.", "invalid_customer");
  return value;
}
function ofSharedKey({ sender }: Pick<Context, "sender">): void {
  if (!sender || !isSharedAccount(sender.id)) throw new ApiError(403, "Only a shared key has customers.", "shared_key_required");
}
const endUserOf = (input: Record<string, unknown>) => str(input, "end_user").trim().slice(0, 128) || null;
const desk = ({ moderation, results }: Context): ReportDesk => ({ moderation, results });
const aspect = { enum: ["16:9", "9:16", "1:1"], default: "16:9" };
const JOB_STATES = ["queued", "running", "succeeded", "failed", "uncertain"] as const;
/** How far back a filtered or paged list of jobs can reach: the most the engine's list is asked for. */
const JOBS_WINDOW = 500;

const operator = (context: Context): OperatorClient => {
  if (!context.operator) throw new ApiError(403, "This operation needs the operator role.");
  return context.operator;
};

export class ApiError extends Error {
  readonly status: number;
  /** A stable reason a client can act on, such as `mobile_off`. */
  readonly code: string | undefined;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

/** A change the caller's role on the team doesn't allow. */
export const roleRefused = () => new ApiError(403, "Your role on this team doesn't allow that. An owner can do it, or change your role.", "role");

/** The operator device session making the request. These operations mean nothing to any other caller. */
const operatorPhone = (context: Context): OperatorDeviceRecord => {
  if (!context.operatorDevice) throw new ApiError(403, "This needs the console's own session on a phone.", "operator_device_required");
  return context.operatorDevice;
};

/** What a phone can choose to be told, in the order and words its Alerts page shows. A kind added here needs no app release. */
export const ALERT_CHOICES: ReadonlyArray<{ kind: OperatorAlertKind; label: string }> = [
  { kind: "engine_not_ready", label: "The engine stops being ready" },
  { kind: "jobs_failing", label: "Jobs are failing" },
  { kind: "jobs_waiting", label: "A job is left waiting" },
  { kind: "funds_low", label: "Funds are running low" },
  { kind: "reports_waiting", label: "A report is waiting" },
];

/** What each person can be emailed and the webhook told of. A phone's console has nowhere to show what an agent found, so no phone is offered it. */
export const TEAM_ALERT_CHOICES: ReadonlyArray<{ kind: TeamAlertKind; label: string }> = [...ALERT_CHOICES, { kind: "agent_finding", label: "An agent finds something, or someone asks for a change" }];

/** A phone's alerts as its Alerts page reads them. It never holds the push token. */
const alertsOf = async (context: Context, session: OperatorDeviceRecord, state: PhoneAlertState): Promise<OperatorAlerts> => ({
  offered: await context.alerts.offered(session.platform),
  state: state.state,
  kinds: ALERT_CHOICES.map((choice) => ({ ...choice, on: state.kinds.includes(choice.kind) })),
  until: state.until,
  last_alert_at: state.lastAlertAt,
});

/** How long a team agent's key can be made to last. Always for a time: one that is lost ends by itself. */
const AGENT_KEY_DAYS: readonly TeamAgentKeyDays[] = [30, 90, 365];
const PERMISSION_LIMITS = `per_day is one of: ${PERMISSION_KINDS.filter((kind) => PERMISSIONS[kind].limits.length > 0).map((kind) => `${PERMISSIONS[kind].limits.join(", ")} for ${kind}`).join("; ")}. Credit counts US dollars. A person always decides prices.`;
const AGENT_KEY_DAYS_INPUT = { type: "number", enum: [...AGENT_KEY_DAYS], default: 90, description: "How many days the key works: 30, 90 or 365" };

export function agentKeyDays(input: Record<string, unknown>): TeamAgentKeyDays {
  if (input.days === undefined) return 90;
  const days = AGENT_KEY_DAYS.find((entry) => entry === input.days);
  if (!days) throw new ApiError(400, `days is one of ${AGENT_KEY_DAYS.join(", ")}.`);
  return days;
}

/** What an owner chose about an agent, held to the choices there are. */
export function agentPermissions(input: Record<string, unknown>): AgentPermission[] {
  if (!Array.isArray(input.permissions) || input.permissions.length === 0) throw new ApiError(400, "permissions is a list of at least one.");
  return input.permissions.map((entry: unknown) => {
    const { kind, mode, per_day = null } = (typeof entry === "object" && entry !== null ? entry : {}) as Record<string, unknown>;
    if (!isPermission({ kind, mode, per_day })) throw new ApiError(400, `Each permission has a kind (${PERMISSION_KINDS.join(", ")}) and a mode: asks, never, or own with per_day. ${PERMISSION_LIMITS}`);
    return { kind, mode, per_day } as AgentPermission;
  });
}

const TEAM_ROLES: readonly OperatorRole[] = ["owner", "member", "viewer"];
const teamRole = (input: Record<string, unknown>): OperatorRole => {
  const role = TEAM_ROLES.find((entry) => entry === input.role);
  if (!role) throw new ApiError(400, `role is one of ${TEAM_ROLES.join(", ")}.`);
  return role;
};
/** A change to someone's place on the team that didn't happen, as the API answers it. */
const teamChanged = (change: "done" | "missing" | "last_owner" | "from_provider"): void => {
  if (change === "missing") throw new ApiError(404, "That person isn't on the team.");
  if (change === "last_owner") throw new ApiError(409, "The team needs an owner. Make someone else an owner first.", "last_owner");
  if (change === "from_provider") throw new ApiError(409, "The identity provider makes this person an operator. Change it there.", "from_provider");
};

/** Who is making a change over the web or the API, for the audit log. The instance's own API token has no person. */
export const changedBy = (context: Context) => ({ userId: context.account?.user.id ?? "operator_token", name: context.account?.user.name ?? "Instance API token", deviceId: null, deviceName: null });

/**
 * The invitation the signed-in person is answering, by its id. Only one that is waiting for them is found, so
 * an id is never enough to answer someone else's, and the link that answers it never leaves the instance.
 */
const waitingInvitation = async (context: Context, id: unknown) => {
  signedIn(context);
  const invitation = (await context.client.listAccounts()).data.invitations.find((entry) => entry.id === id);
  if (!invitation) throw new ApiError(404, "That invitation is no longer open.", "invitation_closed");
  return invitation;
};

/** The person's accounts as an app is told of them: an invitation without the link that answers it. */
const accountList = (list: Accounts): AccountList => ({
  ...list,
  invitations: list.invitations.map(({ id, workspace_name, invited_by_name, role, expires_at }) => ({ id, workspace_name, invited_by_name, role, expires_at })),
});

const signedIn = (context: Context): Account => {
  if (!context.account) throw new ApiError(403, "This needs a signed-in person, not an API key.", "account_required");
  return context.account;
};

/** The session of someone using Livepeer's own Studio. API keys aren't for anything else to read or change: not another app, an agent, a phone or a key. */
const inStudio = (context: Context): { userId: string; sessionId: string } => {
  const { user, browserId } = signedIn(context);
  if (context.via !== "app" || !context.agent?.studio || !browserId) throw new ApiError(403, "API keys are managed in Livepeer Studio or on the instance's own pages, and by no other app.", "studio_only");
  return { userId: user.id, sessionId: browserId };
};

/** Before anything that gives out a new secret: its person has to have signed in or confirmed just now, so a stolen sign-in makes no keys. */
const confirmedInStudio = async (context: Context): Promise<void> => {
  if (!await context.confirmation.until(inStudio(context).sessionId)) throw new ApiError(403, "Confirm it's you before you make a key.", "confirm_first");
};

/** A key the API client wouldn't make or change as asked, as an answer. Told by its name, as `NOT_STARTED` is. */
const keyAnswer = async <T>(work: Promise<{ data: T | null }>): Promise<T> => {
  const { data } = await work.catch((cause: unknown) => {
    if (cause instanceof Error && cause.name === "ApiKeyRefused") throw new ApiError(400, cause.message, `key_${(cause as Error & { code?: string }).code}`);
    throw cause;
  });
  return found(data, "API key");
};

/** What a key is held to, from a request. What is left out stays as it is. */
const KEY_TERMS = {
  limit_credits: { type: ["integer", "null"], minimum: 1, maximum: MAX_SPENDING_LIMIT, description: "The most it may spend in a calendar month (UTC), in credits, or null for no limit" },
  daily_limit_credits: { type: ["integer", "null"], minimum: 1, maximum: MAX_SPENDING_LIMIT, description: "The most it may spend in a day (UTC), in credits, or null for no limit" },
  expires_at: { type: ["string", "null"], description: "When it stops working, as an ISO date and time, or null for never" },
  models: { type: ["array", "null"], items: { type: "string" }, description: "The only models it may run, by their names before any size, or null for every model" },
};
function keyTermsIn(input: Record<string, unknown>): { limitCredits?: number | null; dailyLimitCredits?: number | null; expiresAt?: string | null; models?: string[] | null } {
  const given = <T>(name: keyof typeof KEY_TERMS, is: (value: unknown) => value is T): T | null | undefined => {
    const value = input[name];
    if (value === undefined || value === null || is(value)) return value as T | null | undefined;
    throw new ApiError(400, `${name} isn't what it should be: ${KEY_TERMS[name].description}.`, "invalid_input");
  };
  const credits = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_SPENDING_LIMIT;
  const [limitCredits, dailyLimitCredits, expiresAt, models] = [given("limit_credits", credits), given("daily_limit_credits", credits), given("expires_at", (value) => typeof value === "string"), given("models", (value): value is string[] => Array.isArray(value) && value.every((model) => typeof model === "string"))];
  return { ...(limitCredits === undefined ? {} : { limitCredits }), ...(dailyLimitCredits === undefined ? {} : { dailyLimitCredits }), ...(expiresAt === undefined ? {} : { expiresAt }), ...(models === undefined ? {} : { models }) };
}

/** Points the app that is calling at a workspace, or at the person's own account. False for a caller that keeps its place elsewhere. */
const workIn = async ({ via, account, agent, devices, agents }: Context, workspaceId: string | null): Promise<boolean> => {
  if (via === "device" && account?.deviceId) return devices.setWorkspace(account.deviceId, workspaceId);
  return via === "app" && agent ? agents.setWorkspace(agent.id, workspaceId) : false;
};

const sender = (context: Context): ReportSender => {
  if (!context.sender) throw new ApiError(403, "This needs a signed-in person or an API key.", "account_required");
  return context.sender;
};

/** A person with too many reports open is told so in words an app shows as they are. */
const filed = <T>(work: Promise<T>): Promise<T> =>
  work.catch((cause: unknown) => {
    // By its name: this file is also read by the client generator, which imports only types.
    throw cause instanceof Error && cause.name === "TooManyReports" ? new ApiError(409, cause.message, "too_many") : cause;
  });

/** Changes to a workspace, a plan or a balance refuse in sentences written for the person, which an app shows as they are. */
async function refusable<T>(work: Promise<{ data: T }>): Promise<T> {
  try {
    return (await work).data;
  } catch (cause) {
    // Only a plain error is a refusal. The rest have names of their own, and their own answers.
    if (cause instanceof Error && cause.name === "Error" && cause.message) throw new ApiError(409, cause.message, "refused");
    throw cause;
  }
}

const memberRole = (input: Record<string, unknown>): "admin" | "member" => {
  if (input.role !== "admin" && input.role !== "member") throw new ApiError(400, "role is admin or member.");
  return input.role;
};
const MEMBER_ROLE: Schema = { enum: ["admin", "member"] };
const purchaseRef: Schema = { ...text("Your reference for this one purchase, 1 to 200 printable characters without spaces. Repeat a purchase that got no clear answer with the same one, and it is made once"), pattern: OPERATION_REF };
const purchase = (input: Record<string, unknown>): string => {
  const ref = operationRefIn(input);
  if (!ref) throw new ApiError(400, "Send operation_ref with a purchase, so that it is made once however often it is tried.", "missing_input");
  return ref;
};
const moneyIn = (input: Record<string, unknown>): Money => {
  const amount = str(input, "amount");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(amount)) throw new ApiError(400, "amount is a decimal, such as 25.00.");
  return { amount, currency: str(input, "currency") };
};
/** Whether a character may be marked for adults only by this caller. */
const matureIn = async (context: Context, input: Record<string, unknown>): Promise<{ mature?: boolean }> => {
  if (typeof input.mature !== "boolean") return {};
  if (input.mature && !(await context.adultShown())) throw new ApiError(403, "Turn on adult content in Settings on the web first.", "adult_off");
  return { mature: input.mature };
};
const MATURE: Schema = { type: "boolean", description: "For adults only. Needs adult content switched on by the person, which is done on the web" };

const found = <T>(value: T | null, what: string): T => {
  if (value === null) throw new ApiError(404, `${what} not found`);
  return value;
};

/** Changes the person's settings. A setting there isn't, a value one can't take and adult content without a confirmed age are refused by name. */
async function changePreferences(client: ApiClient, input: Record<string, unknown>): Promise<Preferences> {
  try {
    return (await client.updatePreferences(preferencesPatch(input))).data;
  } catch (error) {
    if (error instanceof PreferenceRefused) throw new ApiError(400, error.message, "invalid_preference");
    throw error;
  }
}

/** A moment a caller gave, as the record keeps it. */
function momentGiven(input: Record<string, unknown>, name: string): string | undefined {
  if (input[name] === undefined) return undefined;
  const at = new Date(String(input[name]));
  if (Number.isNaN(at.getTime())) throw new ApiError(400, `${name} isn't a date and time. Send one such as 2026-12-27T09:00:00Z.`, "invalid_request");
  return at.toISOString();
}

const CUSTOMER_COSTS_BETWEEN = { from: text("Only jobs created at or after this time (ISO 8601)"), until: text("Only jobs created before this time (ISO 8601). Now, if left out") };
function costsBetween(input: Record<string, unknown>): { from: Date; until: Date } {
  // Up to and including this moment, so that what was only just run counts.
  const until = new Date(momentGiven(input, "until") ?? Date.now() + 1);
  return { from: new Date(momentGiven(input, "from") ?? until.getTime() - 30 * 24 * 3600_000), until };
}

/** What a device remembers that fits a message, as `create_conversation` and `send_message` take it. */
const MEMORIES = {
  type: "array",
  maxItems: MEMORY_LIMITS.sent,
  items: { type: "string", maxLength: MEMORY_LIMITS.text },
  description: "What the person's device remembers that fits this message, as plain sentences, the best fit first. The agent is shown them for this turn. They are not written into the conversation or kept",
} as const;

/** A request about memory the instance won't carry out, as the API says it. */
function memoryError(cause: unknown): unknown {
  if (cause instanceof MemoryLimited) return new ApiError(429, cause.message, "rate_limited");
  return cause instanceof MemoryRefused ? new ApiError(400, cause.message, "invalid_memory_request") : cause;
}

const SHARED = { type: "boolean", description: "Whether everyone in the workspace can use them" };

/** The words a character is made of, as `create_character` and `update_character` take them. */
const CHARACTER_FIELDS = {
  name: { type: "string", maxLength: CHARACTER_LIMITS.name, description: "Their name" },
  tagline: { type: "string", maxLength: CHARACTER_LIMITS.tagline, description: "One line about them, shown under their name" },
  description: { type: "string", maxLength: CHARACTER_LIMITS.description, description: "Who they are: how they move and speak, and what they care about" },
  greeting: { type: "string", maxLength: CHARACTER_LIMITS.greeting, description: "The first thing they say in a new conversation" },
  look: { type: "string", maxLength: CHARACTER_LIMITS.look, description: "How they look, in words. This is what a model is told when it draws them. Without it their description is used" },
} as const;

/** A character's pictures, as a request names them. */
const CHARACTER_PICTURES = {
  picture_ids: { type: "array", maxItems: MAX_PICTURES, items: { type: "string" }, description: "Their pictures, as ids of the person's own pictures, the portrait first. From request_upload with purpose `character`, or from search_library. A shared character takes only pictures made on this instance, and a character for adults only takes none" },
  rights_confirmed: { type: "boolean", description: "The person says they have the right to use the pictures and that anyone shown in them has agreed. Needed with the first picture, and refused with rights_needed without it" },
} as const;

/** The pictures a request carries, when it names any. */
function characterPictures(input: Record<string, unknown>): { picture_ids?: string[]; rights_confirmed?: boolean } {
  const ids = input.picture_ids;
  if (ids !== undefined && (!Array.isArray(ids) || ids.some((id) => typeof id !== "string"))) throw new ApiError(400, "Send picture_ids as a list of ids.");
  return { ...(Array.isArray(ids) ? { picture_ids: ids as string[] } : {}), ...(input.rights_confirmed === true ? { rights_confirmed: true } : {}) };
}

/** The character fields a request carries, trimmed and held to their lengths. */
function characterFields(input: Record<string, unknown>): Partial<Record<keyof typeof CHARACTER_LIMITS, string>> {
  const fields: Partial<Record<keyof typeof CHARACTER_LIMITS, string>> = {};
  for (const key of Object.keys(CHARACTER_LIMITS) as Array<keyof typeof CHARACTER_LIMITS>) {
    if (typeof input[key] !== "string") continue;
    const value = input[key].trim();
    if (value.length > CHARACTER_LIMITS[key]) throw new ApiError(400, `${key} is longer than ${CHARACTER_LIMITS[key]} characters.`);
    fields[key] = value;
  }
  return fields;
}

/** A character the instance wouldn't make or change, as the API says it. */
function characterError(cause: unknown): unknown {
  if (!(cause instanceof Error) || cause.name !== "CharacterRefused") return cause;
  const code = (cause as { code?: string }).code;
  // `invalid` is a bad request. The rest are well-formed and refused by a rule, each with its own code.
  return new ApiError(code === "invalid" ? 400 : 409, cause.message, code);
}

/** A character this caller may see: not for adults only unless they are shown those, not taken down, not blocked. */
async function character(context: Context, slug: string): Promise<Character> {
  const value = (await context.client.getCharacter(slug)).data;
  // Its maker always finds their own. Anyone else needs adult content on for one that is for adults.
  if (!value || (value.mature && !value.mine && !(await context.adultShown())) || !(await context.moderation.visible(context.account?.user.id ?? null))(value)) throw new ApiError(404, "Character not found");
  return value;
}

/** A character someone else shared, which is what can be reported or blocked. */
async function shared(context: Context, slug: string): Promise<Character> {
  const value = await character(context, slug);
  if (value.mine) throw new ApiError(400, "That character is yours.");
  return value;
}

/**
 * Every operation the instance exposes to agents and developers. The REST API and the MCP
 * server are both generated from this list, and each entry calls one API client function, so the
 * API can do exactly what the interface can.
 */
export const OPERATIONS: Operation[] = [
  { name: "get_instance", description: "Describe this instance: its name, logo and theme, what it serves, how to sign in and its content settings.", method: "GET", path: "/instance", output: "InstanceDescription", public: true, input: object({}), run: async ({ instance }) => instance },
  {
    name: "create_device_session",
    description: "Native apps: collect a finished sign-in with the one-time code from the sign-in callback and the PKCE verifier. Answers with a device session token, shown once.",
    method: "POST",
    path: "/auth/device",
    output: "DeviceToken",
    public: true,
    mcp: false,
    input: object({ code: text("The code from the sign-in callback"), verifier: text("The PKCE verifier whose challenge started the sign-in"), platform: { enum: ["ios", "android"] }, device_name: text("The device's own name, shown in the list of devices") }, ["code", "verifier", "platform"]),
    run: async ({ devices }, input) => {
      const token = await devices.redeemCode({ code: str(input, "code"), verifier: str(input, "verifier"), deviceName: str(input, "device_name"), platform: input.platform === "android" ? "android" : "ios" });
      if (!token) throw new ApiError(400, "That sign-in expired or was already used. Sign in again.", "sign_in_expired");
      return token;
    },
  },
  {
    name: "end_device_session",
    description: "Native apps: sign this device out by ending the device session making the request.",
    method: "DELETE",
    path: "/auth/device",
    output: "Deleted",
    mcp: false,
    input: object({}),
    run: async (context) => {
      const { user, deviceId } = signedIn(context);
      if (!deviceId) throw new ApiError(400, "Only a device session can sign itself out here.");
      return { deleted: await context.devices.revoke(user.id, deviceId) };
    },
  },
  {
    name: "get_me",
    description: "The signed-in person: their name, email, balance, whether they run this instance and their role on its team. An app the owner runs may ask this, and an agent may not.",
    method: "GET",
    path: "/me",
    output: "Me",
    input: object({}),
    run: async (context) => {
      const { user, role } = signedIn(context);
      // A phone or an app never carries an operator's role itself (`authenticate`), so it is read here, only to be shown.
      const teamRole = role === "operator" ? (context.operatorRole ?? context.team.roleOf(user.id)) : null;
      const [balance, list, team_role] = await Promise.all([context.client.getCreditBalance(), context.client.listAccounts(), teamRole]);
      const account = list.data.accounts.find((entry) => entry.id === list.data.current) ?? list.data.accounts[0];
      return { ...user, role, team_role, balance: balance.data, account };
    },
  },
  {
    name: "list_accounts",
    description: "The workspaces the person can work in (their own first, each with their role, its balance where they may see it, and whose money it spends), which one is current, and invitations waiting, to answer with accept_invitation or decline_invitation.",
    method: "GET",
    path: "/accounts",
    output: "AccountList",
    input: object({}),
    run: async (context) => {
      signedIn(context);
      return accountList((await context.client.listAccounts()).data);
    },
  },
  {
    name: "accept_invitation",
    description: "Join the workspace an invitation waiting for the person is for. A native app, or an app the owner runs, starts working in it at once. Answers with their accounts as they now stand.",
    method: "POST",
    path: "/invitations/{id}/accept",
    output: "AccountList",
    input: object({ id: { type: "string", description: "An invitation id from list_accounts." } }, ["id"]),
    run: async (context, input) => {
      const invitation = await waitingInvitation(context, input.id);
      const workspace = (await context.client.acceptInvitation(invitation.token)).data;
      const list = (await context.client.listAccounts()).data;
      // An app moves into the workspace it just joined, as the web does.
      const moved = await workIn(context, workspace.id);
      return accountList(moved ? { ...list, current: workspace.id } : list);
    },
  },
  {
    name: "decline_invitation",
    description: "Decline an invitation waiting for the person. Answers with their accounts, the invitation gone.",
    method: "POST",
    path: "/invitations/{id}/decline",
    output: "AccountList",
    input: object({ id: { type: "string", description: "An invitation id from list_accounts." } }, ["id"]),
    run: async (context, input) => {
      const invitation = await waitingInvitation(context, input.id);
      await context.client.declineInvitation(invitation.token);
      return accountList((await context.client.listAccounts()).data);
    },
  },
  {
    name: "switch_account",
    description: "From a native app or an app the owner runs: work in another of the person's workspaces. Everything the app then reads and makes is in that one.",
    method: "POST",
    path: "/accounts/current",
    output: "AccountList",
    mcp: false,
    input: object({ account_id: { type: "string", description: "An account id from list_accounts." } }, ["account_id"]),
    run: async (context, input) => {
      signedIn(context);
      // A browser keeps its place in its session, and a key belongs to one account: only an app switches here.
      if (context.via !== "device" && context.via !== "app") throw new ApiError(400, "Only an app switches accounts this way.", "device_only");
      const list = (await context.client.listAccounts()).data;
      const target = list.accounts.find((entry) => entry.id === input.account_id);
      if (!target) throw new ApiError(404, "You don't belong to that account.", "not_a_member");
      if (!await workIn(context, target.kind === "workspace" ? target.id : null)) throw new ApiError(401, "This app is no longer signed in.");
      return accountList({ ...list, current: target.id });
    },
  },
  { name: "list_devices", description: "List the phones and tablets signed in to the person's account, most recently used first.", method: "GET", path: "/devices", output: ["DeviceSession"], input: object({}), run: async (context) => { const { user, deviceId } = signedIn(context); return context.devices.list(user.id, deviceId); } },
  {
    name: "revoke_device",
    description: "Sign one of the person's devices out. The app on it returns to signed out on its next request.",
    method: "DELETE",
    path: "/devices/{id}",
    output: "Deleted",
    input: object({ id: text("Device session id, from list_devices") }, ["id"]),
    run: async (context, input) => {
      if (!await context.devices.revoke(signedIn(context).user.id, str(input, "id"))) throw new ApiError(404, "Device not found");
      return { deleted: true };
    },
  },
  {
    name: "list_sign_in_methods",
    description: "List the ways the person can sign in: their passkeys, accounts elsewhere such as Google, and a password. `readable` is false when this instance can't ask its identity provider. Adding and removing one is done on the provider's own pages.",
    method: "GET",
    path: "/sign-in-methods",
    output: "HeldSignInMethods",
    input: object({}),
    run: async (context) => context.signInMethods.of(signedIn(context).user.id),
  },
  { name: "list_browser_sessions", description: "List the browsers signed in to the person's account on the web, most recently used first.", method: "GET", path: "/browsers", output: ["BrowserSession"], input: object({}), run: async (context) => { const { user, browserId } = signedIn(context); return context.browsers.list(user.id, browserId ?? null); } },
  {
    name: "revoke_browser_session",
    description: "Sign one of the person's browsers out. It is asked to sign in again on its next request.",
    method: "DELETE",
    path: "/browsers/{id}",
    output: "Deleted",
   
    input: object({ id: text("Browser session id, from list_browser_sessions") }, ["id"]),
    run: async (context, input) => {
      if (!await context.browsers.revoke(signedIn(context).user.id, str(input, "id"))) throw new ApiError(404, "Browser not found");
      return { deleted: true };
    },
  },
  {
    name: "revoke_other_browser_sessions",
    description: "Sign the person out of every browser but the one asking. Asked from a phone, that is every browser.",
    method: "DELETE",
    path: "/browsers",
    output: "Deleted",
   
    input: object({}),
    run: async (context) => {
      const { user, browserId } = signedIn(context);
      return { deleted: (await context.browsers.revokeOthers(user.id, browserId ?? null)) > 0 };
    },
  },
  { name: "list_agents", description: "List the agents the person connected by signing in, most recently used first.", method: "GET", path: "/agents", output: ["ConnectedAgent"], mcp: false, input: object({}), run: async (context) => context.agents.list(signedIn(context).user.id) },
  {
    name: "set_agent_limit",
    description: "Set the most one of the person's agents may spend in a calendar month (UTC), in a day (UTC), or both. Null takes a limit away, and one left out stays as it is. With a limit it can only make things whose price is known before they start.",
    method: "PATCH",
    path: "/agents/{id}",
    output: "ConnectedAgent",
    mcp: false,
    input: object({ id: text("Agent id, from list_agents"), limit_credits: { type: ["integer", "null"], minimum: 1, maximum: MAX_AGENT_LIMIT, description: "Credits a month, or null" }, daily_limit_credits: { type: ["integer", "null"], minimum: 1, maximum: MAX_AGENT_LIMIT, description: "Credits a day, or null" } }, ["id"]),
    run: async (context, input) => {
      const { id: userId } = signedIn(context).user;
      const given = (name: "limit_credits" | "daily_limit_credits"): number | null => {
        const credits = input[name];
        if (credits === null || (typeof credits === "number" && Number.isInteger(credits) && credits >= 1 && credits <= MAX_AGENT_LIMIT)) return credits;
        throw new ApiError(400, `${name} is a whole number of credits, or null for no limit.`);
      };
      const change = { ...(input.limit_credits === undefined ? {} : { limitCredits: given("limit_credits") }), ...(input.daily_limit_credits === undefined ? {} : { dailyLimitCredits: given("daily_limit_credits") }) };
      if (Object.keys(change).length === 0) throw new ApiError(400, "Send limit_credits, daily_limit_credits or both.");
      return found(await context.agents.setLimit(userId, str(input, "id"), change), "Agent");
    },
  },
  {
    name: "disconnect_agent",
    description: "Disconnect one of the person's agents. It stops on its next request, and has to be connected again.",
    method: "DELETE",
    path: "/agents/{id}",
    output: "Deleted",
    mcp: false,
    input: object({ id: text("Agent id, from list_agents") }, ["id"]),
    run: async (context, input) => {
      if (!await context.agents.revoke(signedIn(context).user.id, str(input, "id"))) throw new ApiError(404, "Agent not found");
      return { deleted: true };
    },
  },
  {
    name: "list_api_keys",
    description: "From Livepeer Studio: the API keys of the account in use, what every personal key here is held to, and until when a key can be made without confirming who it is again.",
    method: "GET",
    path: "/keys",
    output: "OwnApiKeys",
    mcp: false,
    input: object({}),
    run: async (context) => {
      const { sessionId } = inStudio(context);
      const [keys, rules, confirmed_until] = await Promise.all([context.client.listApiKeys(), context.client.getKeyRules(), context.confirmation.until(sessionId)]);
      const { maxDays, limitCredits, models } = rules.data;
      return { keys: keys.data, rules: { max_days: maxDays, limit_credits: limitCredits, models }, confirmed_until };
    },
  },
  {
    name: "confirm_person",
    description: "From Livepeer Studio: hand in the code from this instance's confirmation page (`/connect/approve` with `purpose=confirm`), which its person gets by signing in again. Keys can be made for a few minutes after it.",
    method: "POST",
    path: "/keys/confirm",
    output: "PersonConfirmed",
    mcp: false,
    input: object({ code: text("The code the page sent back"), verifier: text("The PKCE verifier behind the challenge it was asked with") }, ["code", "verifier"]),
    run: async (context, input) => {
      const { userId, sessionId } = inStudio(context);
      const confirmed = context.confirmation.read(str(input, "code"), str(input, "verifier"));
      if (!confirmed) throw new ApiError(400, "That confirmation isn't valid, or it ran out. Confirm again.", "confirm_first");
      if (confirmed.userId !== userId) throw new ApiError(403, "You confirmed with a different account from the one you use here.", "someone_else");
      await context.confirmation.note(sessionId, confirmed.at);
      const confirmed_until = await context.confirmation.until(sessionId);
      if (!confirmed_until) throw new ApiError(400, "That confirmation ran out. Confirm again.", "confirm_first");
      return { confirmed_until };
    },
  },
  {
    name: "create_api_key",
    description: "From Livepeer Studio: make an API key for the account in use. Its person has to have confirmed it is them just before (`confirm_first`). The key itself is in this answer and never again.",
    method: "POST",
    path: "/keys",
    output: "CreatedApiKey",
    mcp: false,
    input: object({ label: text("A name for it"), ...KEY_TERMS }, ["label"]),
    run: async (context, input) => {
      await confirmedInStudio(context);
      return keyAnswer(context.client.createApiKey(str(input, "label"), keyTermsIn(input)));
    },
  },
  {
    name: "change_api_key",
    description: "From Livepeer Studio: change what one of the person's keys may spend, when it ends and which models it may run. What is left out stays as it is.",
    method: "PATCH",
    path: "/keys/{id}",
    output: "ApiKey",
    mcp: false,
    input: object({ id: text("Key id, from list_api_keys"), ...KEY_TERMS }, ["id"]),
    run: async (context, input) => {
      inStudio(context);
      return keyAnswer(context.client.changeApiKey(str(input, "id"), keyTermsIn(input)));
    },
  },
  {
    name: "replace_api_key",
    description: "From Livepeer Studio: give one of the person's keys a new secret, which is in this answer and never again. Asks for the same confirmation as create_api_key.",
    method: "POST",
    path: "/keys/{id}/replace",
    output: "CreatedApiKey",
    mcp: false,
    input: object({ id: text("Key id, from list_api_keys"), keep_old: { type: "boolean", default: false, description: "Whether the old one works for another 24 hours. Otherwise it stops at once" } }, ["id"]),
    run: async (context, input) => {
      await confirmedInStudio(context);
      return keyAnswer(context.client.replaceApiKey(str(input, "id"), input.keep_old === true));
    },
  },
  {
    name: "revoke_api_key",
    description: "From Livepeer Studio: stop one of the person's keys for good.",
    method: "POST",
    path: "/keys/{id}/revoke",
    output: "ApiKey",
    mcp: false,
    input: object({ id: text("Key id, from list_api_keys") }, ["id"]),
    run: async (context, input) => {
      inStudio(context);
      return keyAnswer(context.client.revokeApiKey(str(input, "id")));
    },
  },
  {
    name: "create_operator_device_session",
    description: "Native apps: collect a finished operator sign-in with its one-time code and PKCE verifier, and enrol the phone's public key. Answers with an operator device session token, shown once.",
    method: "POST",
    path: "/auth/operator-device",
    output: "OperatorDeviceToken",
    public: true,
    mcp: false,
    input: object({ code: text("The code from the sign-in callback"), verifier: text("The PKCE verifier whose challenge started the sign-in"), platform: { enum: ["ios", "android"] }, device_name: text("The phone's own name, shown in the list of operator phones"), public_key: text("The phone's P-256 public key, base64: the uncompressed point (iOS) or its SubjectPublicKeyInfo (Android)") }, ["code", "verifier", "platform", "public_key"]),
    run: async ({ operatorDevices, instance, alerts }, input) => {
      if (!instance.surfaces.mobile_console) throw new ApiError(403, "This service doesn't offer its console on phones.", "mobile_console_off");
      const token = await operatorDevices.redeemCode({ code: str(input, "code"), verifier: str(input, "verifier"), deviceName: str(input, "device_name"), platform: input.platform === "android" ? "android" : "ios", publicKey: str(input, "public_key") });
      if (!token) throw new ApiError(400, "That sign-in expired, was already used, or came without a usable key. Sign in again.", "sign_in_expired");
      // Enrolling needs nothing from the web console, so every other operator's phone is told.
      alerts.phoneAdded(token.device.id);
      return token;
    },
  },
  {
    name: "delete_operator_device_session",
    description: "Native apps: sign this phone out of the console by ending the operator device session making the request.",
    method: "DELETE",
    path: "/auth/operator-device",
    output: "Deleted",
    mcp: false,
    input: object({}),
    run: async (context) => ({ deleted: await context.operatorDevices.end(operatorPhone(context)) }),
  },
  {
    name: "create_operator_challenge",
    description: "Native apps: ask for a nonce for the phone's key to sign, to unlock the console or to confirm one change. It is good once, for 60 seconds.",
    method: "POST",
    path: "/operator/device/challenge",
    output: "OperatorChallenge",
    mcp: false,
    input: object({ purpose: text("\"unlock\", or the name of the operation to confirm"), input_hash: text("For a change: base64url SHA-256 of the operation's whole input as canonical JSON (keys in order, no spacing)") }, ["purpose"]),
    run: async (context, input) => {
      const session = operatorPhone(context);
      const purpose = str(input, "purpose");
      if (purpose === "unlock") return context.operatorDevices.challenge(session, null);
      const operation = OPERATIONS.find((entry) => entry.name === purpose);
      if (operation?.mobile !== "confirm") throw new ApiError(400, "purpose is \"unlock\" or an operation a phone confirms.");
      const inputHash = str(input, "input_hash");
      if (!/^[\w-]{43}$/.test(inputHash)) throw new ApiError(400, "input_hash is the base64url SHA-256 of the operation's input.");
      return context.operatorDevices.challenge(session, { operation: operation.name, inputHash });
    },
  },
  {
    name: "unlock_operator_device_session",
    description: "Native apps: open the console on this phone for five minutes, with the phone's signature over an unlock nonce.",
    method: "POST",
    path: "/operator/device/unlock",
    output: "OperatorUnlock",
    mcp: false,
    input: object({ nonce: text("The nonce from create_operator_challenge"), signature: text("The phone key's signature, base64url DER, over \"livepeer-operator-unlock\\n<nonce>\"") }, ["nonce", "signature"]),
    run: async (context, input) => {
      const unlocked = await context.operatorDevices.unlock(operatorPhone(context), str(input, "nonce"), str(input, "signature"));
      if (!unlocked) throw new ApiError(401, "That wasn't this phone's signature over a fresh nonce.", "proof_required");
      return unlocked;
    },
  },
  { name: "list_prompt_starters", description: "List the starting points shown on Home, each with example requests.", method: "GET", path: "/starters", output: ["PromptStarter"], public: true, input: object({}), run: async ({ client }) => (await client.listPromptStarters()).data },
  { name: "list_showcase", description: "List the examples in the instance's gallery, each with the request that made it.", method: "GET", path: "/showcase", output: ["ShowcaseItem"], public: true, input: object({}), run: async ({ client }) => (await client.listShowcase()).data },
  { name: "list_agent_models", description: "List the language models the agent can run on, for the model menu.", method: "GET", path: "/agent-models", output: ["AgentModel"], public: true, input: object({}), run: async ({ client }) => (await client.listAgentModels()).data },
  { name: "list_agent_model_menu", description: "List the agent's model menu as the interface shows it: one row per language model, named and described, with the app to send as agent_model. Hidden when there are fewer than two rows.", method: "GET", path: "/agent-models/menu", output: ["AgentModelEntry"], public: true, input: object({}), run: async ({ agentModelMenu }) => agentModelMenu() },
  { name: "get_chat_availability", description: "Whether the agent has a language model to answer with right now. When it hasn't, a message that needs one is answered with a line saying chat isn't available, and nothing is charged; a message with an attachment, a character or a link is still taken.", method: "GET", path: "/agent-models/availability", output: "ChatAvailability", public: true, input: object({}), run: async ({ chatAvailability }) => chatAvailability() },
  { name: "list_capability_labels", description: "List the readable name of each capability on offer and each model the agent can run on, as the interface shows it, with the model that does the work when known.", method: "GET", path: "/offerings/labels", output: ["CapabilityLabel"], public: true, input: object({}), run: async ({ labels }) => labels() },
  {
    name: "list_capabilities",
    description: "List the capabilities discovered on the network that this instance offers. With `place`, only those it offers in one part of its interface: what the agent can use in chat, what Create makes things with, real-time sessions for Live, or what can convert or export something in the library.",
    method: "GET",
    path: "/offerings",
    output: ["Offering"],
    public: true,
    input: object({ place: { enum: [...CAPABILITY_PLACES] } }),
    run: async ({ client, offeredIn }, input) => {
      if (input.place === undefined) return (await client.listOfferings()).data;
      const place = CAPABILITY_PLACES.find((entry) => entry === input.place);
      if (!place) throw new ApiError(400, `place is one of ${CAPABILITY_PLACES.join(", ")}.`);
      return offeredIn(place);
    },
  },
  { name: "list_models", description: "List the model behind each capability on offer, with the most context it takes, where its runners say.", method: "GET", path: "/offerings/models", output: ["AppModel"], public: true, input: object({}), run: async ({ models }) => models() },
  {
    name: "list_catalogue",
    description: "List everything on offer as the interface's Models and Playground pages do: where each is used, what it costs the caller in credits, and a request to start from for one that a single request runs.",
    method: "GET",
    path: "/offerings/catalogue",
    output: ["CatalogueModel"],
    public: true,
    // An agent has list_capabilities, which is shorter.
    mcp: false,
    input: object({}),
    run: async ({ catalogue }) => catalogue(),
  },
  { name: "run_capability", unpriced: true, description: "Run any discovered capability with a request body of your own.", method: "POST", path: "/run", output: "CapabilityRun", input: object({ app: text("Capability name from list_capabilities"), request: { type: "object", description: "The request body for the capability" }, customer: CUSTOMER }, ["app"]), run: async (context, input) => (await context.client.runCapability(str(input, "app"), input.request ?? {}, customerIn(context, input))).data },
  { name: "get_run_cost", description: "What a run made with run_capability cost, by its job_id. `credits_final` is false until it has settled, which can take a minute: ask again.", method: "GET", path: "/run/{id}/cost", output: "RunCost", input: object({ id: text("job_id from run_capability") }, ["id"]), run: async ({ client }, input) => found((await client.getRunCost(str(input, "id"))).data, "Run") },
  { name: "list_studio_mediums", description: "List the studio's mediums (video, image, audio) as the interface shows them: each one's modes, with the capability each mode runs and whether it is on offer, and its shapes, lengths and resolutions.", method: "GET", path: "/studio", output: ["StudioMedium"], public: true, input: object({}), run: async ({ studioMediums }) => studioMediums() },
  {
    name: "quote_generation",
    description: "What one result of a generation would cost, before starting it, and whether the balance covers it. To change a video, send its library id as source: the price depends on how long it is, and one the model can't take is refused here with why. `approximate` marks a price that depends on how long the job takes.",
    method: "GET",
    path: "/generations/quote",
    output: "Quote",
    public: true,
    input: object({ kind: { enum: ["video", "image", "audio"] }, app: text("Capability to use"), duration_seconds: { type: ["number", "null"] }, resolution: { enum: [...VIDEO_RESOLUTIONS, null] }, source: text("Library id of the video to change, for a capability that changes one") }, ["kind", "app"]),
    run: async ({ client }, input) =>
      (
        await client.quoteGeneration({
          kind: input.kind as "video" | "image" | "audio",
          app: str(input, "app"),
          prompt: "",
          aspect: "16:9",
          duration_seconds: input.duration_seconds === undefined || input.duration_seconds === null || input.duration_seconds === "" ? null : Number(input.duration_seconds),
          resolution: VIDEO_RESOLUTIONS.find((resolution) => resolution === input.resolution) ?? null,
          ...(typeof input.source === "string" && input.source ? { source: input.source } : {}),
        }).catch((cause: unknown) => {
          throw generationError(cause);
        })
      ).data,
  },
  {
    name: "create_generation",
    description: "Generate a video, image or audio clip. Returns a job to poll with get_generation. Refused when the balance doesn't cover it, and with too_many_in_progress when as many as the account may have are already in flight (four for a person, more for a shared key); nothing is charged for a refusal. Send your own operation_ref to make a retry safe: the same one starts, and charges for, one generation. A capability that works from an input takes it as a library item id (from search_library, or a finished generation's media_id): image-to-video takes first_frame, last_frame and up to three references; video-to-video and image-edit need a source and take one reference, or on a model that swaps people a photo of each new person, up to four, from left to right. A model that changes a video keeps its length, and list_studio_mediums says how long it may be and whether a reference is needed. A video it can't take is refused with input_unsuitable before anything is charged.",
    method: "POST",
    path: "/generations",
    output: "Generation",
    input: object(
      { kind: { enum: ["video", "image", "audio"] }, app: text("Capability to use, e.g. text-to-video"), prompt: { ...text("What to make. May be empty on a model that swaps people, which works from the photos"), minLength: 0 }, aspect, duration_seconds: { type: ["number", "null"] }, resolution: { enum: [...VIDEO_RESOLUTIONS, null] }, negative_prompt: text("What to leave out"), first_frame: text("Library id of the image a video starts from"), last_frame: text("Library id of the image a video ends on"), references: { type: "array", items: { type: "string" }, description: "Library ids of images to follow" }, source: text("Library id of the video or picture to change"), operation_ref: { ...text("Your reference for this one generation, 1 to 200 printable characters without spaces. Repeat a request that got no clear answer with the same reference and the same input, and you get the generation it started. A different request under it is refused with operation_ref_conflict. To make something again, use a new one"), pattern: OPERATION_REF }, customer: CUSTOMER },
      ["kind", "app", "prompt"],
    ),
    run: async (context, input) => {
      if (!str(input, "prompt").trim() && !takenBy(str(input, "app"))?.includes("reference")) throw new ApiError(400, "Missing: prompt", "missing_input");
      const operationRef = operationRefIn(input);
      const customer = customerIn(context, input);
      try {
        return (await context.client.createGeneration({ ...generationRequestFrom(input.kind as "video" | "image" | "audio", str(input, "app"), input), ...(customer ? { customer } : {}) }, operationRef)).data;
      } catch (cause) {
        throw generationError(cause);
      }
    },
  },
  { name: "get_generation", description: "Check a generation. It is queued, then running, then succeeded with the library item it became (media_id) or failed with why (failure). progress is null unless whoever runs the job reports it.", method: "GET", path: "/generations/{id}", output: "Generation", input: object({ id: text("Generation id") }, ["id"]), run: async ({ client }, input) => found((await client.getGeneration(str(input, "id"))).data, "Generation") },
  { name: "list_generations", description: "List the account's generations, newest first. Pass open to list only those still waiting or being made, which is how a client finds work it started before it was closed.", method: "GET", path: "/generations", output: ["Generation"], input: object({ open: { type: "boolean", description: "Only those still waiting or being made" } }), run: async ({ client }, input) => (await client.listGenerations(input.open === true || input.open === "true" ? { open: true } : {})).data },
  {
    name: "cancel_generation",
    description: "Cancel a generation that is still waiting. Nothing is charged. One that is already being made can't be stopped and answers 409 already_started.",
    method: "POST",
    path: "/generations/{id}/cancel",
    output: "Generation",
    input: object({ id: text("Generation id") }, ["id"]),
    run: async ({ client }, input) => {
      try {
        return found((await client.cancelGeneration(str(input, "id"))).data, "Generation");
      } catch (cause) {
        throw generationError(cause);
      }
    },
  },
  {
    name: "extract_memories",
    unpriced: true,
    description: `Write short memories from the end of a conversation, for the person's device to keep: what they like and what they are working on. Send the last few messages, at most ${MEMORY_LIMITS.window}, and what the device already keeps that is near them so nothing is written twice. Answers with at most ${MEMORY_LIMITS.drafts}, often none. The instance keeps none of it. It runs on the agent's language model and is charged like a reply.`,
    method: "POST",
    path: "/memories/extract",
    output: ["MemoryDraft"],
    input: object(
      {
        messages: { type: "array", maxItems: MEMORY_LIMITS.window, items: { type: "object", properties: { role: { enum: ["user", "agent"] }, text: { type: "string" } }, required: ["role", "text"] }, description: "What was said, oldest first" },
        known: { type: "array", maxItems: MEMORY_LIMITS.known, items: { type: "string", maxLength: MEMORY_LIMITS.text }, description: "Memories the device already keeps that are near this conversation" },
      },
      ["messages"],
    ),
    run: async ({ client }, input) => {
      try {
        return (await client.extractMemories({ messages: memoryWindow(input.messages), known: memoriesFrom(input.known) })).data;
      } catch (cause) {
        throw memoryError(cause);
      }
    },
  },
  {
    name: "embed_texts",
    description: `Turn up to ${MEMORY_LIMITS.embedTexts} texts into vectors, for a device to keep beside its memories and search them by. The instance makes them with its own small model: nothing is sent to the network, nothing is charged, and nothing is kept. Each vector is scaled to unit length and sent as one signed byte a number, in base64. With no texts it answers only with the model that would make them. \`model\` is null and there are no vectors on an instance without the model, and a device then searches by keyword. Each person is held to a number of texts a minute.`,
    method: "POST",
    path: "/embeddings",
    output: "Embeddings",
    input: object({ texts: { type: "array", maxItems: MEMORY_LIMITS.embedTexts, items: { type: "string" }, description: "The texts, each read up to its first 600 characters" } }, ["texts"]),
    run: async ({ client }, input) => {
      try {
        return (await client.embedTexts(textsToEmbed(input.texts))).data;
      } catch (cause) {
        throw memoryError(cause);
      }
    },
  },
  { name: "list_conversations", description: "List the user's conversations with the agent, newest first.", method: "GET", path: "/conversations", output: ["ConversationSummary"], input: object({}), run: async ({ client }) => (await client.listConversations()).data },
  {
    name: "create_conversation",
    unpriced: true,
    description: "Start a conversation with the agent. It plans the job, calls capabilities and reports each step.",
    method: "POST",
    path: "/conversations",
    output: "Conversation",
    input: object({ text: text("The request"), app: text("Optional capability to use"), aspect, duration_seconds: { type: "number", default: 5 }, attachment_ids: { type: "array", items: { type: "string" }, description: "Library item ids to work from" }, agent_model: text("Language model to run the agent, from list_agent_models; leave out to let the agent choose"), character_slug: text("A character to put on screen"), memories: MEMORIES }, ["text"]),
    run: async ({ client }, input) => (await client.createConversation(message(input))).data,
  },
  { name: "get_conversation", description: "Read a conversation, including the agent's steps, results and any video analysis.", method: "GET", path: "/conversations/{id}", output: "Conversation", input: object({ id: text("Conversation id") }, ["id"]), run: async ({ client }, input) => found((await client.getConversation(str(input, "id"))).data, "Conversation") },
  { name: "send_message", unpriced: true, description: "Send a follow-up message in a conversation.", method: "POST", path: "/conversations/{id}/messages", output: "Conversation", input: object({ id: text("Conversation id"), text: text("The message"), app: text("Optional capability to use"), aspect, duration_seconds: { type: "number", default: 5 }, attachment_ids: { type: "array", items: { type: "string" } }, agent_model: text("Language model to run the agent; leave out to let the agent choose"), character_slug: text("A character to put on screen"), history: { type: "array", items: { type: "object", properties: { id: { type: "string" }, role: { enum: ["user", "agent"] }, text: { type: "string" }, attachment_ids: { type: "array", items: { type: "string" } }, created_at: { type: "string" } }, required: ["id", "role", "text", "created_at"] }, description: "What was said so far, as the device kept it, oldest first. Read only when the instance no longer has the conversation, which it then carries on under the same id" }, memories: MEMORIES }, ["id", "text"]), run: async ({ client }, input) => found((await client.sendMessage(str(input, "id"), { ...message(input), ...history(input) })).data, "Conversation") },
  { name: "delete_conversation", description: "Delete a conversation. Its shots stay in the library. This can't be undone.", method: "DELETE", path: "/conversations/{id}", output: "Deleted", input: object({ id: text("Conversation id") }, ["id"]), run: async ({ client }, input) => {
      if (!(await client.deleteConversation(str(input, "id"))).data) throw new ApiError(404, "Conversation not found");
      return { deleted: true };
    } },
  { name: "search_library", description: "Search the user's media by what is in it: subjects, places, actions, tags.", method: "GET", path: "/library", output: ["MediaItem"], input: object({ query: text("What to look for"), kind: { enum: ["video", "image", "audio"] } }), run: async ({ client }, input) => (await client.listMedia({ ...(input.query ? { query: str(input, "query") } : {}), ...(input.kind ? { kind: input.kind as "video" | "image" | "audio" } : {}) })).data },
  {
    name: "share_media",
    description: "Show something the person made to everyone in their workspace, or take it back. Until it is shared only they can see it.",
    method: "PATCH",
    path: "/library/{id}",
    output: "MediaItem",
    // Who sees someone's work is theirs to decide, not an agent's.
    mcp: false,
    input: object({ id: text("Library item id"), shared: { type: "boolean", description: "True to share it, false to take it back" } }, ["id", "shared"]),
    run: async (context, input) => found(await refusable(context.client.shareMedia(str(input, "id"), input.shared === true)), "Library item"),
  },
  { name: "delete_media", description: "Delete an item from the library. This can't be undone.", method: "DELETE", path: "/library/{id}", output: "Deleted", input: object({ id: text("Library item id") }, ["id"]), run: async ({ client }, input) => ({ deleted: (await client.deleteMedia(str(input, "id"))).data }) },
  {
    name: "report_result",
    description: "Report something made here, such as an offensive picture or video, to the people who run the instance. They can open that one result and the words it was made from until they have decided. A person can have 20 of their own open at once; one more is refused with too_many. From an app, send this when one of its users reports something, and follow the decision with get_result_report. As an agent, send it only when the person asks.",
    method: "POST",
    path: "/library/{id}/report",
    output: "ResultReport",
    input: object({ id: text("Library item id: a finished generation's `media_id`"), ...REPORT_WORDS, end_user: END_USER }, ["id", "reason"]),
    run: async (context, input) => {
      const from = sender(context);
      const words = { ...reportWords(input), endUser: endUserOf(input) };
      const item = found(await reportableResult(context.client, str(input, "id")), "Result");
      return fileReport(desk(context), context.instance, context.alerts, () => filed(context.results.report(from, item, words)));
    },
  },
  {
    name: "report_reply",
    description: "Report one of the agent's replies in a conversation, such as offensive words, to the people who run the instance. They can read that one reply and the message it answers until they have decided. A person can have 20 of their own open at once; one more is refused with too_many. Follow the decision with get_result_report. As an agent, send it only when the person asks.",
    method: "POST",
    path: "/conversations/{id}/messages/{message_id}/report",
    output: "ResultReport",
    input: object({ id: text("Conversation id"), message_id: text("The reply's message id"), ...REPORT_WORDS, text: text("The reply's words, as the device kept them. Read only when the instance no longer has the conversation"), asked: text("The message it answers, as the device kept it. Read only with `text`"), end_user: END_USER }, ["id", "message_id", "reason"]),
    run: async (context, input) => {
      const from = sender(context);
      const words = { ...reportWords(input), endUser: endUserOf(input) };
      const reply = found(await reportableReply(context.client, str(input, "id"), str(input, "message_id"), { text: input.text, asked: input.asked }), "Reply");
      return fileReport(desk(context), context.instance, context.alerts, () => filed(context.results.reportReply(from, reply, words)));
    },
  },
  {
    name: "get_result_report",
    description: "Follow a report you sent with report_result or report_reply. Its state is open until the people who run the instance decide, then dismissed, when they left the result as it is, or removed, when they deleted it here. If you kept a copy of a removed one, delete that too.",
    method: "GET",
    path: "/reports/{id}",
    output: "ResultReport",
    input: object({ id: text("Report id, from report_result or report_reply") }, ["id"]),
    run: async (context, input) => found(await context.results.sent(str(input, "id"), sender(context)), "Report"),
  },
  {
    name: "request_upload",
    description: "Ask to add a photo or video from the device to the library. Answers with where to send the file: send its bytes to `url` with `method` and exactly the `headers` given, and no sign-in, since the address is its own permission and may be on another host. An address starting with `/` is on this instance. Then call complete_upload.",
    method: "POST",
    path: "/uploads",
    output: "UploadTicket",
    // A file comes from a person's device; an agent attaches by library id or by link.
    mcp: false,
    input: object(
      {
        kind: { enum: ["image", "video"] },
        name: text("The file's name, which becomes the item's title"),
        content_type: text("The file's media type, such as image/jpeg or video/mp4"),
        size_bytes: { type: "number", description: "The file's size in bytes" },
        aspect: { enum: ["16:9", "9:16", "1:1"] },
        purpose: { enum: ["library", "character"], default: "library", description: "What the file is for. A `character` picture stays out of the library: name it in a character's picture_ids, and it goes when the character lets go of it" },
      },
      ["kind", "name", "content_type", "size_bytes"],
    ),
    run: async ({ client }, input) => {
      if (input.kind !== "image" && input.kind !== "video") throw new ApiError(400, "Send kind as image or video.");
      const aspect = input.aspect === "16:9" || input.aspect === "9:16" || input.aspect === "1:1" ? input.aspect : undefined;
      try {
        return (await client.requestUpload({ kind: input.kind, name: str(input, "name"), content_type: str(input, "content_type"), size_bytes: Number(input.size_bytes), ...(aspect ? { aspect } : {}), ...(input.purpose === "character" ? { purpose: "character" as const } : {}) })).data;
      } catch (cause) {
        throw uploadError(cause);
      }
    },
  },
  {
    name: "complete_upload",
    description: "Say that the file a request_upload ticket was given for has been sent. The instance checks it arrived as declared and answers with the library item. Safe to repeat.",
    method: "POST",
    path: "/uploads/{id}/complete",
    output: "MediaItem",
    mcp: false,
    input: object({ id: text("The ticket's id, from request_upload") }, ["id"]),
    run: async ({ client }, input) => {
      try {
        const item = (await client.completeUpload(str(input, "id"))).data;
        if (!item) throw new ApiError(404, "That upload wasn't asked for, or it took too long. Choose the file again.", "upload_expired");
        return item;
      } catch (cause) {
        throw uploadError(cause);
      }
    },
  },
  { name: "understand_video", unpriced: true, description: "Ask about a video: summarise it, find moments, answer a question.", method: "POST", path: "/understand", output: "VideoAnalysis", input: object({ source: text("A URL or a library item id"), question: text("What to find out") }, ["source", "question"]), run: async ({ client }, input) => (await client.analyseVideo({ source: str(input, "source"), question: str(input, "question") })).data },
  {
    name: "list_characters",
    characters: true,
    description: "List characters to cast in a scene: the person's own, then those shared on the instance. Characters for adults only are listed only to someone on the web who switched adult content on.",
    method: "GET",
    path: "/characters",
    output: ["Character"],
    public: true,
    input: object({ query: text("Filter by name, role or subject"), scope: { enum: ["mine", "public"], description: "Only the person's own, or only the shared ones" } }),
    run: async (context, input) => {
      const visible = await context.moderation.visible(context.account?.user.id ?? null);
      const scope = input.scope === "mine" || input.scope === "public" ? { scope: input.scope } as const : {};
      return (await context.client.listCharacters({ ...(input.query ? { query: str(input, "query") } : {}), ...scope, includeMature: await context.adultShown() })).data.filter(visible);
    },
  },
  { name: "get_character", characters: true, description: "One character: who they are, how they open and who made them.", method: "GET", path: "/characters/{slug}", output: "Character", public: true, input: object({ slug: text("The character's slug") }, ["slug"]), run: async (context, input) => character(context, str(input, "slug")) },
  {
    name: "create_character",
    characters: true,
    description: "Create a character to cast in scenes. It is private unless shared with everyone in the workspace, or made public to everyone on the instance.",
    method: "POST",
    path: "/characters",
    output: "Character",
    input: object({ ...CHARACTER_FIELDS, visibility: { enum: ["private", "public"], default: "private" }, shared: SHARED, mature: MATURE, ...CHARACTER_PICTURES }, ["name", "description", "greeting"]),
    run: async (context, input) => {
      const { client } = context;
      const fields = characterFields(input);
      const { mature = false } = await matureIn(context, input);
      if (!fields.name || !fields.description || !fields.greeting) throw new ApiError(400, "A character needs a name, who they are and how they open.");
      try {
        return (await client.createCharacter({ name: fields.name, tagline: fields.tagline ?? "", description: fields.description, greeting: fields.greeting, look: fields.look ?? "", visibility: input.visibility === "public" ? "public" : "private", ...(input.shared === true ? { shared: true } : {}), mature, ...characterPictures(input) })).data;
      } catch (cause) {
        throw characterError(cause);
      }
    },
  },
  {
    name: "update_character",
    characters: true,
    description: "Change one of the person's own characters: any of its words, or whether it is shared. Its slug stays the same, so links to it keep working.",
    method: "PATCH",
    path: "/characters/{slug}",
    output: "Character",
    input: object({ slug: text("The character's slug"), ...CHARACTER_FIELDS, visibility: { enum: ["private", "public"] }, shared: SHARED, mature: MATURE, ...CHARACTER_PICTURES }, ["slug"]),
    run: async (context, input) => {
      const { client } = context;
      const mature = await matureIn(context, input);
      try {
        return found((await client.updateCharacter(str(input, "slug"), { ...characterFields(input), ...mature, ...(input.visibility === "public" || input.visibility === "private" ? { visibility: input.visibility } : {}), ...(typeof input.shared === "boolean" ? { shared: input.shared } : {}), ...characterPictures(input) })).data, "Character");
      } catch (cause) {
        throw characterError(cause);
      }
    },
  },
  {
    name: "delete_character",
    description: "Delete one of the person's own characters. What was made with it stays in the library. This can't be undone.",
    method: "DELETE",
    path: "/characters/{slug}",
    output: "Deleted",
    mcp: false,
    input: object({ slug: text("The character's slug") }, ["slug"]),
    run: async ({ client }, input) => {
      if (!(await client.deleteCharacter(str(input, "slug"))).data) throw new ApiError(404, "Character not found");
      return { deleted: true };
    },
  },
  {
    name: "report_character",
    characters: true,
    description: "Report a shared character to the instance's operator, with a reason.",
    method: "POST",
    path: "/characters/{slug}/report",
    output: "CharacterReport",
    input: object({ slug: text("The character's slug"), ...REPORT_WORDS }, ["slug", "reason"]),
    run: async (context, input) => {
      const { user } = signedIn(context);
      const found = await shared(context, str(input, "slug"));
      const { reason, note } = reportWords(input);
      return fileReport(desk(context), context.instance, context.alerts, () => context.moderation.report(user.id, found, reason, note));
    },
  },
  {
    name: "block_character",
    characters: true,
    description: "Block a shared character: it, and everything else by its author, is hidden from the person from now on.",
    method: "POST",
    path: "/characters/{slug}/block",
    output: "CharacterBlock",
    input: object({ slug: text("The character's slug") }, ["slug"]),
    run: async (context, input) => context.moderation.block(signedIn(context).user.id, await shared(context, str(input, "slug"))),
  },
  { name: "start_call", characters: true, unpriced: true, description: "Call a character, by voice or on video. It is billed by the second until it is ended.", method: "POST", path: "/characters/{slug}/calls", output: "CharacterCall", mcp: false, input: object({ slug: text("The character's slug"), mode: { enum: ["voice", "video"], default: "voice" } }, ["slug"]), run: async (context, input) => (await context.client.startCall((await character(context, str(input, "slug"))).slug, input.mode === "video" ? "video" : "voice")).data },
  { name: "end_call", description: "End a call with a character.", method: "DELETE", path: "/calls/{id}", output: "CharacterCall", mcp: false, input: object({ id: text("Call id, from start_call") }, ["id"]), run: async ({ client }, input) => found((await client.endCall(str(input, "id"))).data, "Call") },
  { name: "get_account", description: "The user's plan, the plans and credit packs on offer, and what the payment provider supports.", method: "GET", path: "/account", output: "PlanAndCredits", input: object({}), plans: "none", run: async ({ client, instance }) => {
    const { data } = await client.getAccount();
    return instance.payments_mode === "owner" ? { ...data, plan: null, plans: [], packs: [], top_up: null, by_card: null } : data;
  } },
  {
    name: "buy_credit_pack",
    description: "Buy a credit pack, from get_account, for the account the person is working in. In a workspace only its owner may.",
    method: "POST",
    path: "/account/packs",
    output: "CreditBalance",
    mcp: false,
    plans: "refused",
    input: object({ pack_id: text("Pack id, from get_account"), operation_ref: purchaseRef }, ["pack_id", "operation_ref"]),
    run: async (context, input) => {
      signedIn(context);
      return refusable(context.client.buyCreditPack(str(input, "pack_id"), purchase(input)));
    },
  },
  {
    name: "buy_credits",
    description: "Buy an amount of credit of the person's own choosing, within the range get_account gives.",
    method: "POST",
    path: "/account/credits",
    output: "CreditBalance",
    mcp: false,
    plans: "refused",
    input: object({ amount: { type: "string", pattern: "^\\d{1,9}(\\.\\d{1,2})?$", description: "How much, as a decimal" }, currency: text("Its currency, such as USD"), operation_ref: purchaseRef }, ["amount", "currency", "operation_ref"]),
    run: async (context, input) => {
      signedIn(context);
      return refusable(context.client.buyCredits(moneyIn(input), purchase(input)));
    },
  },
  {
    name: "start_purchase",
    description: "Buy credits by card, where get_account says by_card. Answers with the address of a page of Stripe's to pay on. The person comes back to return_path with card_payment, the purchase's id, in it.",
    method: "POST",
    path: "/account/purchases",
    output: "PurchasePage",
    mcp: false,
    plans: "refused",
    input: object({ amount: { type: "string", pattern: "^\\d{1,9}(\\.\\d{1,2})?$", description: "How much to pay, as a decimal" }, currency: text("Its currency, such as USD"), return_path: text("The page of this instance to come back to, such as /studio/settings/plan"), operation_ref: purchaseRef }, ["amount", "currency", "return_path", "operation_ref"]),
    run: async (context, input) => {
      signedIn(context);
      return refusable(context.client.startPurchase({ amount: moneyIn(input), returnPath: str(input, "return_path"), operationRef: purchase(input) }));
    },
  },
  {
    name: "get_purchase",
    description: "Where one of the person's own purchases by card has got to. Its credits are there once it is added.",
    method: "GET",
    path: "/account/purchases/{id}",
    output: "CreditPurchase",
    mcp: false,
    plans: "refused",
    input: object({ id: text("Purchase id, from start_purchase") }, ["id"]),
    run: async (context, input) => {
      signedIn(context);
      return found((await context.client.getPurchase(str(input, "id"))).data, "Purchase");
    },
  },
  {
    name: "change_plan",
    description: "Choose or switch the plan of the account the person is working in, or cancel it with null. Answers with the account as it then stands.",
    method: "PUT",
    path: "/account/plan",
    output: "PlanAndCredits",
    mcp: false,
    plans: "refused",
    input: object({ plan_id: { type: ["string", "null"], description: "Plan id, from get_account, or null for none" } }),
    run: async (context, input) => {
      signedIn(context);
      if (typeof input.plan_id !== "string" && input.plan_id !== null) throw new ApiError(400, "plan_id is a plan's id, or null for none.");
      await refusable(context.client.changePlan(input.plan_id));
      return (await context.client.getAccount()).data;
    },
  },
  { name: "list_owners", description: "Who to ask for a larger budget, where the instance's owner pays. Nobody on an instance that sells, or for someone on the team that runs it.", method: "GET", path: "/owners", output: ["InstanceOwner"], mcp: false, input: object({}), run: async (context) => (signedIn(context).role === "operator" || !ownerPays(context.instance) ? [] : context.owners()) },
  {
    name: "create_workspace",
    description: "Make a workspace, which the person then owns. An app starts working in it at once. Answers with their accounts as they now stand.",
    method: "POST",
    path: "/workspaces",
    output: "AccountList",
    mcp: false,
    input: object({ name: text("The workspace's name") }, ["name"]),
    run: async (context, input) => {
      signedIn(context);
      const workspace = await refusable(context.client.createWorkspace(str(input, "name")));
      const list = (await context.client.listAccounts()).data;
      return accountList((await workIn(context, workspace.id)) ? { ...list, current: workspace.id } : list);
    },
  },
  { name: "get_workspace", description: "The workspace the person is working in: its members, each with their role and what they used, and invitations waiting, as the person's role lets them see it.", method: "GET", path: "/workspace", output: "WorkspaceDetail", mcp: false, input: object({}), run: async (context) => { signedIn(context); return found((await context.client.getWorkspace()).data, "Workspace"); } },
  { name: "rename_workspace", description: "Rename the workspace the person is working in.", method: "PATCH", path: "/workspace", output: "Workspace", mcp: false, input: object({ name: text("The new name") }, ["name"]), run: async (context, input) => { signedIn(context); return refusable(context.client.renameWorkspace(str(input, "name"))); } },
  { name: "invite_member", description: "Make a link that lets someone join the workspace, once, within 7 days. With an email address, only an account with that address can use it, and asking again renews it.", method: "POST", path: "/workspace/invitations", output: "WorkspaceInvitation", mcp: false, input: object({ email: text("Their email address, so nobody else can use the link"), role: MEMBER_ROLE }, ["role"]), run: async (context, input) => { signedIn(context); return refusable(context.client.inviteMember({ email: input.email == null ? null : str(input, "email"), role: memberRole(input) })); } },
  { name: "revoke_invitation", description: "Withdraw an invitation to the workspace.", method: "DELETE", path: "/workspace/invitations/{id}", output: "Deleted", mcp: false, input: object({ id: text("Invitation id, from get_workspace") }, ["id"]), run: async (context, input) => { signedIn(context); return { deleted: await refusable(context.client.revokeInvitation(str(input, "id"))) }; } },
  { name: "set_member_role", description: "Make a member of the workspace an admin, or an admin a member.", method: "PATCH", path: "/workspace/members/{id}", output: "WorkspaceMember", mcp: false, input: object({ id: text("The member's user id, from get_workspace"), role: MEMBER_ROLE }, ["id", "role"]), run: async (context, input) => { signedIn(context); return refusable(context.client.setMemberRole(str(input, "id"), memberRole(input))); } },
  {
    name: "set_member_limit",
    description: "Set the most a member may spend from the workspace in a calendar month (UTC), or take the limit away. The owner has none.",
    method: "PUT",
    path: "/workspace/members/{id}/limit",
    output: "WorkspaceDetail",
    mcp: false,
    input: object({ id: text("The member's user id, from get_workspace"), credits: { type: ["integer", "null"], minimum: 1, maximum: MAX_AGENT_LIMIT, description: "Credits a month, or null for no limit" } }, ["id"]),
    run: async (context, input) => {
      signedIn(context);
      const { credits } = input;
      if (credits !== null && !(typeof credits === "number" && Number.isInteger(credits) && credits >= 1 && credits <= MAX_AGENT_LIMIT)) throw new ApiError(400, "credits is a whole number, or null for no limit.");
      await refusable(context.client.setMemberLimit(str(input, "id"), credits));
      return found((await context.client.getWorkspace()).data, "Workspace");
    },
  },
  { name: "remove_member", description: "Remove someone from the workspace.", method: "DELETE", path: "/workspace/members/{id}", output: "Deleted", mcp: false, input: object({ id: text("The member's user id, from get_workspace") }, ["id"]), run: async (context, input) => { signedIn(context); return { deleted: await refusable(context.client.removeMember(str(input, "id"))) }; } },
  { name: "transfer_workspace", description: "Make another member the workspace's owner. The person becomes an admin.", method: "POST", path: "/workspace/transfer", output: "Workspace", mcp: false, input: object({ user_id: text("The new owner's user id, from get_workspace") }, ["user_id"]), run: async (context, input) => { signedIn(context); return refusable(context.client.transferOwnership(str(input, "user_id"))); } },
  {
    name: "leave_workspace",
    description: "Leave the workspace the person is working in. An app goes back to their own. Answers with their accounts as they now stand.",
    method: "POST",
    path: "/workspace/leave",
    output: "AccountList",
    mcp: false,
    input: object({}),
    run: async (context) => {
      signedIn(context);
      await refusable(context.client.leaveWorkspace());
      await workIn(context, null);
      // What they left is no longer theirs to be in, so the one they start in is current.
      return accountList((await context.client.listAccounts()).data);
    },
  },
  { name: "get_member_usage", description: "What the workspace used, by member and by API key. For its owner and admins.", method: "GET", path: "/workspace/usage", output: ["MemberUsageRow"], mcp: false, input: object({}), run: async (context) => { signedIn(context); return refusable(context.client.getMemberUsage()); } },
  { name: "get_preferences", description: "The user's settings: asking before spending, default shape and length, Enter to send, memory, and adult content.", method: "GET", path: "/preferences", output: "Preferences", input: object({}), run: async ({ client }) => (await client.getPreferences()).data },
  {
    name: "update_preferences",
    description: "Change some of the user's settings. A setting that doesn't exist, or a value one can't take, is refused. Adult content and the age confirmation can only be changed on the web, never from a phone.",
    method: "PATCH",
    path: "/preferences",
    output: "Preferences",
    input: object({
      confirmBeforeSpending: { type: "boolean", description: "Ask before spending in chat" },
      enterSends: { type: "boolean", description: "Enter sends a message on the web" },
      defaultAspect: { enum: [...PREFERENCE_ASPECTS] },
      defaultDuration: { type: "number", description: `Default length in seconds: ${PREFERENCE_DURATIONS.join(", ")}` },
      ageConfirmed: { type: "boolean", description: "Confirmed to be 18 or over (web only)" },
      adultContent: { type: "boolean", description: "Show adult content (web only)" },
      memory: { type: "boolean", description: "Tell the agent what the person's device remembers about them" },
      makeMemories: { type: "boolean", description: "Write new memories as the person talks" },
    }),
    run: async (context, input) => {
      // App stores let adult content be switched on only on the website, so a phone can't change it.
      if (context.account?.deviceId && ("adultContent" in input || "ageConfirmed" in input)) throw new ApiError(403, "Adult content can only be changed on the web.", "web_only");
      return changePreferences(context.client, input);
    },
  },
  {
    name: "delete_account",
    description: "Delete the signed-in person's account, on their own request: their phones are signed out, and their blocks and API keys forgotten. This can't be undone.",
    method: "DELETE",
    path: "/me",
    output: "Deleted",
    mcp: false,
    input: object({}),
    run: async (context) => {
      const { user } = signedIn(context);
      await context.client.deleteAccount();
      await context.devices.revokeAll(user.id);
      await context.browsers.endAll(user.id);
      await context.passkeys.forget(user.id);
      await context.operatorDevices.revokeUser(user.id, "account deleted");
      await context.moderation.forget(user.id);
      await context.results.forget(user.id);
      await context.forgetBuilderKey(user.id);
      await context.forgetApiKeys(user.id);
      await context.agents.endAll(user.id);
      await context.forgetInvitation(user.id);
      return { deleted: true };
    },
  },
  { name: "get_privacy", description: "Who can see a job on this instance: the instance operator and the compute operator, for each way of running it.", method: "GET", path: "/privacy", output: "PrivacyDescription", public: true, input: object({}), run: async ({ privacy }) => privacy() },
  { name: "get_balance", description: "The user's balance and budget: what they were given, what they have used and what is left. Only the owner and admins of a workspace are told. For anyone else `withheld` is true and the amounts are zero.", method: "GET", path: "/balance", output: "CreditBalance", input: object({}), run: async ({ client }) => (await client.getCreditBalance()).data },
  {
    name: "list_jobs",
    description: "The user's own jobs, newest first, with how each ended and what it cost. The cost is null until it is final. At most 100.",
    method: "GET",
    path: "/jobs",
    output: ["OwnJob"],
    input: object({ limit: { type: "integer", minimum: 1, maximum: 100, default: 50 } }),
    run: async ({ client }, input) => (await client.listJobs(typeof input.limit === "number" ? input.limit : undefined)).data,
  },
  { name: "get_usage", description: "What the user has spent, by capability, and recent jobs.", method: "GET", path: "/usage", output: "Usage", input: object({}), run: async ({ client }) => (await client.getUsage()).data },
  {
    name: "get_customer_costs",
    description: "With a shared key: what each of your customers cost, for the ones you named with `customer`, most first. `customer` is null for what you ran without naming one. `cost_usd` is what the network was paid; `pending` counts jobs whose cost isn't final and so isn't in it. Without from, the 30 days before until. Jobs from before `since` were never counted.",
    method: "GET",
    path: "/usage/customers",
    output: "CustomerCosts",
    input: object(CUSTOMER_COSTS_BETWEEN),
    run: async (context, input) => {
      ofSharedKey(context);
      return (await context.client.getCustomerCosts(costsBetween(input))).data;
    },
  },
  {
    name: "forget_customer",
    description: "With a shared key: take one of your customers' ids off everything kept here for this key. What they cost stays, under no customer. `deleted` is false when nothing had it.",
    method: "DELETE",
    path: "/usage/customers/{customer}",
    output: "Deleted",
    input: object({ customer: CUSTOMER }, ["customer"]),
    run: async (context, input) => {
      ofSharedKey(context);
      return { deleted: (await context.client.forgetCustomer(customerNamed(input.customer))).data > 0 };
    },
  },
  {
    name: "open_session",
    unpriced: true,
    description: "Open a real-time session, such as a live restyle of a camera. It stays open and is billed by the second until closed.",
    method: "POST",
    path: "/sessions",
    output: "LiveSession",
    input: object({ app: text("A persistent capability, e.g. live-video-to-video"), prompt: text("The look or instruction"), source: { enum: ["camera", "screen"], default: "camera" }, destination_ids: { type: "array", items: { type: "string" } }, record: { type: "boolean", default: false } }, ["app", "prompt"]),
    run: async ({ client }, input) =>
      (await client.startLiveSession({ app: str(input, "app"), source: input.source === "screen" ? "screen" : "camera", prompt: str(input, "prompt"), destination_ids: Array.isArray(input.destination_ids) ? input.destination_ids.map(String) : [], record: input.record === true })).data,
  },
  { name: "update_session", description: "Change a running session's prompt without closing it.", method: "PATCH", path: "/sessions/{id}", output: "LiveSession", input: object({ id: text("Session id"), prompt: text("The new look or instruction") }, ["id", "prompt"]), run: async ({ client }, input) => found((await client.updateLiveSession(str(input, "id"), str(input, "prompt"))).data, "Session") },
  { name: "get_session_health", description: "The latest reading of a running session's output: its bitrate, frames and delay.", method: "GET", path: "/sessions/{id}/health", output: "LiveHealth", mcp: false, input: object({ id: text("Session id") }, ["id"]), run: async ({ client }, input) => found((await client.getLiveHealth(str(input, "id"))).data, "Session") },
  { name: "list_live_looks", description: "List the looks the person saved for Live.", method: "GET", path: "/live/looks", output: ["LiveLook"], mcp: false, input: object({}), run: async ({ client }) => (await client.listLiveLooks()).data },
  { name: "save_live_look", description: "Save a look for Live, to switch to while on air.", method: "POST", path: "/live/looks", output: "LiveLook", mcp: false, input: object({ name: text("What to call it"), prompt: text("The look, in words") }, ["name", "prompt"]), run: async ({ client }, input) => refusable(client.saveLiveLook({ name: str(input, "name"), prompt: str(input, "prompt") })) },
  { name: "list_live_destinations", description: "List where the person's streams can be sent. A stream key is never given back, only its last four characters.", method: "GET", path: "/live/destinations", output: ["LiveDestination"], mcp: false, input: object({}), run: async ({ client }) => (await client.listLiveDestinations()).data },
  {
    name: "add_live_destination",
    description: "Add somewhere to send a stream.",
    method: "POST",
    path: "/live/destinations",
    output: "LiveDestination",
    mcp: false,
    input: object({ platform: { enum: ["youtube", "twitch", "custom"] }, label: text("What to call it"), url: text("The address to stream to"), stream_key: text("Its stream key") }, ["platform", "label", "url", "stream_key"]),
    run: async ({ client }, input) => {
      const platform = (["youtube", "twitch", "custom"] as const).find((entry) => entry === input.platform);
      if (!platform) throw new ApiError(400, "platform is youtube, twitch or custom.");
      return refusable(client.addLiveDestination({ platform, label: str(input, "label"), url: str(input, "url"), stream_key: str(input, "stream_key") }));
    },
  },
  { name: "remove_live_destination", description: "Remove somewhere streams can be sent.", method: "DELETE", path: "/live/destinations/{id}", output: "Deleted", mcp: false, input: object({ id: text("Destination id, from list_live_destinations") }, ["id"]), run: async ({ client }, input) => ({ deleted: (await client.removeLiveDestination(str(input, "id"))).data }) },
  { name: "close_session", description: "Close a real-time session.", method: "DELETE", path: "/sessions/{id}", output: "LiveSession", input: object({ id: text("Session id") }, ["id"]), run: async ({ client }, input) => found((await client.stopLiveSession(str(input, "id"))).data, "Session") },

  // Operator: administering the instance without the console.
  {
    name: "operator_status",
    description: "Operator: whether anything needs attention, today's figures and the state of the service, in one answer.",
    method: "GET",
    path: "/operator/status",
    output: "OperatorStatus",
    input: object({}),
    operator: true,
    mobile: "read",
    run: async (context) => {
      const client = operator(context);
      // An operator always has a role; this guards a context built without one.
      if (!context.operatorRole) throw new ApiError(403, "This operation needs the operator role.");
      const person = context.account?.user ?? null;
      const role = context.describeRole(context.operatorRole);
      return status(client, context.operatorRole, await waitingReports(desk(context), context.instance), context.funds, person && { name: person.name, email: person.email, role_name: role.name, role_can: role.can });
    },
  },
  { name: "operator_overview", description: "Operator: active users, jobs today, revenue, wholesale cost and margin.", method: "GET", path: "/operator/overview", output: "OverviewStats", input: object({}), operator: true, mobile: "read", run: async (context) => (await operator(context).getOverview()).data },
  { name: "operator_health", description: "Operator: engine readiness, discovery freshness, cost sync and version.", method: "GET", path: "/operator/health", output: "EngineHealth", input: object({}), operator: true, mobile: "read", run: async (context) => (await operator(context).getEngineHealth()).data },
  {
    name: "operator_list_users",
    description: "Operator: every account the engine knows, with its allocation and its person's name from sign-in. A query matches a name, an email, a label or an id.",
    method: "GET",
    path: "/operator/users",
    output: ["KnownActor"],
    input: object({ query: text("Part of a name, an email, a label or an id") }),
    operator: true,
    mobile: "read",
    run: async (context, input) => {
      // Names, and a search by name or email, come from sign-in where it can be read.
      return context.nameActors((await operator(context).listActors()).data, str(input, "query"));
    },
  },
  {
    name: "operator_set_user_status",
    description: "Operator: suspend (pause) or resume a user's allocation. Suspending also signs out their phones and tablets, ends any console session they have on a phone, stops their API keys and hides the characters they shared until they are resumed.",
    method: "POST",
    path: "/operator/users/{id}/status",
    output: "Done",
    input: object({ id: text("Actor id"), status: { enum: ["active", "paused"] } }, ["id", "status"]),
    operator: true,
    needs: "suspend_account",
    mobile: "confirm",
    run: async (context, input) => {
      if (input.status !== "active" && input.status !== "paused") throw new ApiError(400, "status is active or paused.");
      const paused = input.status === "paused";
      const ok = (await operator(context).setActorStatus(str(input, "id"), paused ? "paused" : "active")).data;
      // A suspended user's apps and browsers sign out on their next request.
      if (ok && paused) {
        await context.devices.revokeAll(str(input, "id"));
        await context.browsers.endAll(str(input, "id"));
        await context.operatorDevices.revokeUser(str(input, "id"), "suspended");
      }
      // Their API keys and agents stop while they are suspended, and work again once they are resumed.
      if (ok) {
        await context.holdApiKeys(str(input, "id"), paused);
        await context.agents.hold(str(input, "id"), paused);
      }
      // What they shared is hidden from everyone else for as long.
      if (ok) await context.holdCharacters(str(input, "id"), paused);
      return { ok };
    },
  },
  {
    name: "operator_top_up_user",
    description: "Operator: add to a user's budget, as a one-off adjustment. Send your own operation_ref to make a retry safe: the same one is added once.",
    method: "POST",
    path: "/operator/users/{id}/top-up",
    input: object({ id: text("User id"), amount_usd: { type: "number", exclusiveMinimum: 0 }, operation_ref: { ...text("Your reference for this one addition, 1 to 200 printable characters without spaces. Repeat a request that got no clear answer with the same reference, never a new one"), pattern: OPERATION_REF } }, ["id", "amount_usd"]),
    operator: true,
    needs: "adjust_account",
    run: async (context, input) => {
      const operationRef = operationRefIn(input) ?? crypto.randomUUID();
      return operator(context).provider.budgets.topUpAllocation(str(input, "id"), { amount: Number(input.amount_usd).toFixed(2), currency: "USD" }, operationRef);
    },
  },
  { name: "operator_assign_plan", description: "Operator: assign a plan to a user, or remove it with a null plan_id.", method: "POST", path: "/operator/users/{id}/plan", plans: "refused", input: object({ id: text("User id"), plan_id: { type: ["string", "null"] } }, ["id"]), operator: true, needs: "adjust_account", run: async (context, input) => ({ plan: await operator(context).provider.plans.assignPlan(str(input, "id"), typeof input.plan_id === "string" ? input.plan_id : null) }) },
  {
    name: "operator_list_jobs",
    description: "Operator: recent jobs across all users, newest first, with attempts and failures. Filter by state (`queued` is waiting for a runner), by who asked, by model or from a time, and page back with the created_at of the last job seen.",
    method: "GET",
    path: "/operator/jobs",
    output: ["EngineJob"],
    input: object({ limit: { type: "number", default: 50 }, status: { enum: [...JOB_STATES] }, before: text("Only jobs created before this time (ISO 8601): the created_at of the last job on the page before"), user_id: text("Only jobs this account asked for: a person, customer, workspace or shared key"), app: text("Only this model's jobs, by the name the API calls it"), from: text("Only jobs created at or after this time (ISO 8601)") }),
    operator: true,
    mobile: "read",
    run: async (context, input) => {
      const limit = Math.min(Math.max(Math.trunc(Number(input.limit)) || 50, 1), 200);
      const state = JOB_STATES.find((entry) => entry === input.status);
      if (input.status !== undefined && input.status !== "" && !state) throw new ApiError(400, `status is one of ${JOB_STATES.join(", ")}.`);
      const before = input.before === undefined || input.before === "" ? null : Date.parse(str(input, "before"));
      if (before !== null && Number.isNaN(before)) throw new ApiError(400, "before is a time, such as 2026-11-21T09:00:00Z.");
      const from = momentGiven(input, "from");
      const [actor, app] = [input.user_id, input.app].map((value) => (typeof value === "string" && value ? value : null));
      const until = before === null ? undefined : new Date(before).toISOString();
      if (!state && !from && !actor && !app) return (await operator(context).listJobs(limit, until)).data;
      // The engine takes no filter but a time to read back from, so any other is cut from its widest list.
      return (await operator(context).listJobs(JOBS_WINDOW, until)).data.filter((job) => (!state || job.state === state) && (!from || Date.parse(job.created_at) >= Date.parse(from)) && (!actor || job.actor_id === actor) && (!app || job.app === app)).slice(0, limit);
    },
  },
  { name: "operator_costs", description: "Operator: wholesale network cost by class and capability over a number of days.", method: "GET", path: "/operator/costs", output: "CostSummary", input: object({ days: { type: "number", default: 30 } }), operator: true, mobile: "read", run: async (context, input) => (await operator(context).getCostSummary(Number(input.days) || 30)).data },
  { name: "operator_list_statements", description: "Operator: what was added, spent and left in each month, newest first, in cents of a US dollar. Months are in UTC. A month under way is open. What was added and left is null for a month before the instance kept a record of it. earlier says whether there are months before these.", method: "GET", path: "/operator/statements", input: object({ months: { type: "integer", minimum: 1, maximum: 120, default: 12, description: "How many months, counting this one" } }), operator: true, run: async (context, input) => { const { data, earlier } = await context.statements.list(operator(context), input.months === undefined ? undefined : Number(input.months) || 1); return { months: data, earlier }; } },
  {
    name: "operator_get_statement",
    description: "Operator: one month's statement, in cents of a US dollar: what there was at the start, each time money was added, what was spent by model and by person or key, and what was left.",
    method: "GET",
    path: "/operator/statements/{month}",
    input: object({ month: text("The month, such as 2026-11") }, ["month"]),
    operator: true,
    run: async (context, input) => {
      const found = await context.statements.read(operator(context), str(input, "month"));
      if (!found) throw new ApiError(404, "There is no statement for that. Send a month there has been, such as 2026-11.", "not_found");
      return found.data;
    },
  },
  { name: "operator_customer_costs", description: "Operator: what each customer cost that an app named with `customer` over a shared key, most first. Without from, the 30 days before until. `account_id` is the key's account. `customer` is null for what a key ran without naming one.", method: "GET", path: "/operator/costs/customers", output: "CustomerCosts", input: object(CUSTOMER_COSTS_BETWEEN), operator: true, run: async (context, input) => (await operator(context).getCustomerCosts(costsBetween(input))).data },
  { name: "operator_list_reports", description: "Operator: reports of shared characters, open ones first.", method: "GET", path: "/operator/reports", input: object({}), output: ["CharacterReport"], operator: true, mobile: "read", run: async (context) => { operator(context); return context.moderation.reportsWithMakers(context.namesOf); } },
  {
    name: "operator_resolve_report",
    description: "Operator: decide a report. Dismiss leaves the character up; hide takes it off the instance for everyone.",
    method: "POST",
    path: "/operator/reports/{id}",
    output: "CharacterReport",
    input: object({ id: text("Report id"), outcome: { enum: ["dismissed", "hidden"] } }, ["id", "outcome"]),
    operator: true,
    needs: "resolve_report",
    lasting: (input) => input.outcome !== "dismissed",
    mobile: "confirm",
    run: async (context, input) => {
      operator(context);
      if (input.outcome !== "dismissed" && input.outcome !== "hidden") throw new ApiError(400, "outcome is dismissed or hidden.");
      return found(await context.moderation.resolve(str(input, "id"), input.outcome === "hidden" ? "hidden" : "dismissed"), "Report");
    },
  },
  { name: "operator_list_result_reports", description: "Operator: reports of what people made here and of the agent's replies, open ones first. While a report is open it carries the words the result was made from, or the reply and what it answers, for a role that decides reports.", method: "GET", path: "/operator/reports/results", input: object({}), output: ["ReportedResult"], operator: true, mobile: "read", run: async (context) => { operator(context); return context.results.list(context.can("resolve_report"), context.namesOf); } },
  {
    name: "operator_open_reported_result",
    description: "Operator: where to read a reported picture, video or audio clip, for a few minutes. Only while its report is open, and only for a role that decides reports.",
    method: "GET",
    path: "/operator/reports/results/{id}/file",
    output: "ReportedFile",
    input: object({ id: text("Report id") }, ["id"]),
    operator: true,
    needs: "resolve_report",
    mobile: "read",
    run: async (context, input) => {
      operator(context);
      return { address: found(await context.results.file(str(input, "id")), "File") };
    },
  },
  {
    name: "operator_resolve_result_report",
    description: "Operator: decide a report of a result or a reply. Dismiss leaves it where it is; remove deletes a result from the library it is in, for good. A reply is kept by whoever got it, so it can only be dismissed.",
    method: "POST",
    path: "/operator/reports/results/{id}",
    output: "ResultReport",
    input: object({ id: text("Report id"), outcome: { enum: ["dismissed", "removed"] } }, ["id", "outcome"]),
    operator: true,
    needs: "resolve_report",
    lasting: (input) => input.outcome !== "dismissed",
    mobile: "confirm",
    run: async (context, input) => {
      operator(context);
      if (input.outcome !== "dismissed" && input.outcome !== "removed") throw new ApiError(400, "outcome is dismissed or removed.");
      const decided = await context.results.resolve(str(input, "id"), input.outcome).catch((cause: unknown) => {
        // By its name, as with uploads: this file is also read by the client generator, which imports only types.
        if (cause instanceof Error && cause.name === "ReplyIsNotKept") throw new ApiError(400, "A reply can only be dismissed: it is kept by whoever got it.");
        throw cause;
      });
      return found(decided, "Report");
    },
  },
  { name: "operator_list_grants", description: "Operator: grants and their funding.", method: "GET", path: "/operator/grants", output: ["Grant"], input: object({}), operator: true, mobile: "read", run: async (context) => operator(context).provider.budgets.listGrants() },
  {
    name: "operator_new_accounts",
    description: "Operator: the grant a new account starts from and what each one gets, in one sentence. Choosing it is done in the web console.",
    method: "GET",
    path: "/operator/grants/new-accounts",
    output: "NewAccountsStart",
    input: object({}),
    operator: true,
    mobile: "read",
    run: async (context) => {
      const [grants, { start, live }] = await Promise.all([operator(context).provider.budgets.listGrants(), context.newAccounts()]);
      return describeNewAccounts(start, grants, live);
    },
  },
  { name: "operator_create_grant", description: "Operator: create a grant with initial funding. Refused where the payment provider gives an instance one grant, as Clearinghouse Batteries does.", method: "POST", path: "/operator/grants", input: object({ label: text("Grant name"), amount_usd: { type: "number", exclusiveMinimum: 0 } }, ["label", "amount_usd"]), operator: true, needs: "manage_grants", run: async (context, input) => operator(context).provider.budgets.createGrant({ label: str(input, "label"), amount: { amount: Number(input.amount_usd).toFixed(2), currency: "USD" } }) },
  { name: "operator_list_plans", description: "Operator: the provider's plans and allowances.", method: "GET", path: "/operator/plans", plans: "refused", output: ["Plan"], input: object({}), operator: true, mobile: "read", run: async (context) => operator(context).provider.plans.listPlans() },
  { name: "operator_list_keys", description: "Operator: engine access keys.", method: "GET", path: "/operator/keys", input: object({}), operator: true, run: async (context) => (await operator(context).listAccessKeys()).data },
  { name: "operator_set_capability", description: "Operator: set a capability's markup, and whether it is offered. For a model sold by size, as model--720p5s, the name before the dashes sets every size. Owners only; a member switches one on or off with operator_set_capability_enabled.", method: "PATCH", path: "/operator/capabilities", input: object({ app: text("Capability name"), enabled: { type: "boolean" }, markup: { type: ["number", "null"] } }, ["app"]), operator: true, needs: "set_pricing", run: async (context, input) => (await operator(context).updateCapabilitySetting(str(input, "app"), { ...(typeof input.enabled === "boolean" ? { enabled: input.enabled } : {}), ...(input.markup === null || typeof input.markup === "number" ? { markup: input.markup } : {}) })).data },
  {
    name: "operator_set_capability_enabled",
    description: "Operator: switch a capability on or off for this instance. For a model sold by size, as model--720p5s, the name before the dashes switches every size. Its markup is set with operator_set_capability.",
    method: "PATCH",
    path: "/operator/capabilities/enabled",
    input: object({ app: text("Capability name"), enabled: { type: "boolean" } }, ["app", "enabled"]),
    operator: true,
    needs: "switch_capability",
    run: async (context, input) => {
      const client = operator(context);
      if (typeof input.enabled !== "boolean") throw new ApiError(400, "enabled is true or false.");
      return (await client.updateCapabilitySetting(str(input, "app"), { enabled: input.enabled })).data;
    },
  },
  { name: "operator_reset_capabilities", description: "Operator: put every capability back as this instance was deployed with it, forgetting what was enabled, disabled or priced since.", method: "DELETE", path: "/operator/capabilities", output: "Deleted", input: object({}), operator: true, needs: "set_pricing", run: async (context) => ({ deleted: (await operator(context).resetCapabilitySettings()).data }) },
  { name: "operator_list_compute", description: "Operator: the compute operators that ran this instance's recent jobs, with their runners, failures and median response time.", method: "GET", path: "/operator/compute", output: ["ComputeOperator"], input: object({}), operator: true, mobile: "read", run: async (context) => (await operator(context).listComputeOperators()).data },
  {
    name: "operator_list_capabilities",
    description: "Operator: every capability discovered on the network, whether this instance offers it, its markup, and how many runners are ready.",
    method: "GET",
    path: "/operator/capabilities",
    output: ["OfferedCapability"],
    input: object({}),
    operator: true,
    mobile: "read",
    run: async (context): Promise<OfferedCapability[]> => {
      const client = operator(context);
      const [offerings, labels] = await Promise.all([client.listOfferings(), context.labels()]);
      const names = new Map(labels.map((label) => [label.app, label.name]));
      return Promise.all(
        offerings.data.map(async (offering) => {
          const setting = (await client.getCapabilitySetting(offering.app)).data;
          return { app: offering.app, name: names.get(offering.app) ?? offering.app, enabled: setting.enabled, markup: setting.markup, runner_count: offering.runner_count, ready_count: offering.ready_count, stale: offering.stale };
        }),
      );
    },
  },
  { name: "operator_list_devices", description: "Operator: the phones enrolled for the console, with who enrolled each, when it was last used and unlocked, and whether alerts reach it.", method: "GET", path: "/operator/devices", output: ["OperatorPhone"], input: object({}), operator: true, run: async (context) => { operator(context); return context.operatorDevices.list(); } },
  {
    name: "operator_get_alerts",
    description: "Operator, from the console on a phone: this phone's alerts. Whether the instance can send any to it, which kinds are on, and when they end.",
    method: "GET",
    path: "/operator/device/alerts",
    output: "OperatorAlerts",
    input: object({}),
    operator: true,
    mobile: "read",
    run: async (context) => {
      const session = operatorPhone(context);
      operator(context);
      return alertsOf(context, session, context.operatorDevices.alerts(session));
    },
  },
  {
    name: "operator_set_alerts",
    description: "Operator, from the console on a phone: choose which alerts reach this phone and where to send them. No kinds turns alerts off and forgets where the phone is reached.",
    method: "PUT",
    path: "/operator/device/alerts",
    output: "OperatorAlerts",
    input: object(
      {
        kinds: { type: "array", items: { enum: ALERT_CHOICES.map((choice) => choice.kind) }, description: "The kinds to switch on. Empty turns alerts off." },
        push_token: text("The address Apple or Google gave this phone for notifications. Needed unless kinds is empty."),
        environment: { enum: ["production", "development"], description: "iOS only: which of Apple's services issued push_token, from the build's aps-environment. Production unless said." },
      },
      ["kinds"],
    ),
    operator: true,
    needs: "self",
    mobile: "confirm",
    run: async (context, input) => {
      const session = operatorPhone(context);
      operator(context);
      const asked = Array.isArray(input.kinds) ? input.kinds : null;
      const kinds = ALERT_CHOICES.map((choice) => choice.kind).filter((kind) => asked?.includes(kind));
      if (!asked || kinds.length !== asked.length) throw new ApiError(400, `kinds is a list of ${ALERT_CHOICES.map((choice) => choice.kind).join(", ")}, each once.`);
      if (kinds.length === 0) return alertsOf(context, session, await context.operatorDevices.setAlerts(session, { kinds: [], pushToken: null, environment: "production" }));
      if (!await context.alerts.offered(session.platform)) throw new ApiError(409, "This service hasn't set up alerts for this kind of phone.", "alerts_not_offered");
      const pushToken = str(input, "push_token");
      if (!context.alerts.accepts(session.platform, pushToken)) throw new ApiError(400, "push_token isn't an address Apple or Google gives a phone.");
      const environment = session.platform === "ios" && input.environment === "development" ? "development" : "production";
      return alertsOf(context, session, await context.operatorDevices.setAlerts(session, { kinds, pushToken, environment }));
    },
  },
  {
    name: "operator_test_alert",
    description: "Operator, from the console on a phone: send this phone a test alert, to see that alerts reach it. Three an hour.",
    method: "POST",
    path: "/operator/device/alerts/test",
    output: "Done",
    input: object({}),
    operator: true,
    needs: "self",
    // It changes nothing, but it isn't a read: a phone's reads are GETs and everything else carries its own proof.
    mobile: "confirm",
    run: async (context) => {
      const session = operatorPhone(context);
      operator(context);
      const result = await context.alerts.test(session);
      if (result === "off") throw new ApiError(409, "Alerts are off on this phone.", "alerts_off");
      if (result === "limited") throw new ApiError(429, "Three test alerts an hour. Try again later.", "rate_limited");
      return { ok: result === "sent" };
    },
  },
  {
    name: "operator_revoke_device",
    description: "Operator: revoke one operator phone. Its console stops on its next request; the person's user app is not affected.",
    method: "DELETE",
    path: "/operator/devices/{id}",
    output: "Deleted",
    input: object({ id: text("Operator device session id, from operator_list_devices") }, ["id"]),
    operator: true,
    needs: "self",
    run: async (context, input) => {
      operator(context);
      // Anyone may revoke their own phone; someone else's is the team's business.
      const phone = (await context.operatorDevices.list()).find((entry) => entry.id === str(input, "id"));
      if (phone && phone.user_id !== context.account?.user.id && !context.can("manage_team")) throw roleRefused();
      if (!await context.operatorDevices.revoke(str(input, "id"), changedBy(context))) throw new ApiError(404, "Operator phone not found");
      return { deleted: true };
    },
  },
  {
    name: "operator_list_passkeys",
    description: "Operator: your own passkeys for confirming a change in the console on the web, with where each was set up and when it was last used. They sign nobody in.",
    method: "GET",
    path: "/operator/passkeys",
    input: object({}),
    operator: true,
    run: async (context) => {
      operator(context);
      return context.account ? context.passkeys.list(context.account.user.id) : [];
    },
  },
  {
    name: "operator_remove_passkey",
    description: "Operator: remove one of your own passkeys for confirming a change. Without one, the console asks at the sign-in page.",
    method: "DELETE",
    path: "/operator/passkeys/{id}",
    input: object({ id: text("Passkey id, from operator_list_passkeys") }, ["id"]),
    operator: true,
    needs: "self",
    run: async (context, input) => {
      operator(context);
      if (!context.account || !await context.passkeys.remove(context.account.user.id, str(input, "id"))) throw new ApiError(404, "Passkey not found");
      return { deleted: true };
    },
  },
  { name: "operator_revoke_all_devices", description: "Operator: revoke every operator phone at once. Each operator signs in again on their phone to get the console back.", method: "DELETE", path: "/operator/devices", output: "Deleted", input: object({}), operator: true, needs: "manage_team", run: async (context) => { operator(context); return { deleted: await context.operatorDevices.revokeAll(changedBy(context)) > 0 }; } },
  {
    name: "operator_list_team",
    description: "Operator: the people who run this instance, each with their role and how they joined, and the caller's own role. An owner also sees the invitations still waiting.",
    method: "GET",
    path: "/operator/team",
    output: "OperatorTeam",
    input: object({}),
    operator: true,
    run: async (context) => {
      operator(context);
      if (!context.operatorRole) throw new ApiError(403, "This operation needs the operator role.");
      return context.team.view(context.operatorRole);
    },
  },
  {
    name: "operator_create_invitation",
    description: "Operator: invite someone to the team with a role. Answers with a link that works once and lasts 72 hours; it is shown only now. Whoever opens it and signs in joins the team.",
    method: "POST",
    path: "/operator/team/invitations",
    output: "NewOperatorInvitation",
    input: object({ role: { enum: [...TEAM_ROLES] } }, ["role"]),
    operator: true,
    needs: "manage_team",
    run: async (context, input) => {
      operator(context);
      return context.team.invite(changedBy(context), teamRole(input));
    },
  },
  {
    name: "operator_revoke_invitation",
    description: "Operator: revoke an invitation to the team that hasn't been used. Its link stops working.",
    method: "DELETE",
    path: "/operator/team/invitations/{id}",
    output: "Deleted",
    input: object({ id: text("Invitation id, from operator_list_team") }, ["id"]),
    operator: true,
    needs: "manage_team",
    run: async (context, input) => {
      operator(context);
      if (!await context.team.revokeInvitation(changedBy(context), str(input, "id"))) throw new ApiError(404, "Invitation not found, or no longer waiting");
      return { deleted: true };
    },
  },
  {
    name: "operator_list_person_invitations",
    description: "Operator: the links that let new people make an account while sign-up is by invitation or closed. Each has its name, how many people it has admitted out of how many, when it runs out, and who came through it by id. Nobody joins the team through one.",
    method: "GET",
    path: "/operator/invitations",
    output: "PersonInvitation[]",
    input: object({}),
    operator: true,
    run: async (context) => (await operator(context).listPersonInvitations()).data,
  },
  {
    name: "operator_create_person_invitation",
    description: "Operator: make a link that admits new people as ordinary users. Give it a name for your own reference, how many people it admits (1 to 500, 1 when left out) and when it runs out (seven days when left out, 90 at most). The link is in the answer and nowhere else afterwards. One link with a cap runs a closed beta.",
    method: "POST",
    path: "/operator/invitations",
    output: "NewPersonInvitation",
    input: object({ label: text("A name for your own reference, 1 to 60 characters"), max_uses: { type: "integer", minimum: 1, maximum: 500 }, expires_at: text("When it runs out, as an ISO 8601 time within the next 90 days") }, ["label"]),
    operator: true,
    needs: "invite_people",
    run: async (context, input) => {
      const client = operator(context);
      try {
        const made = await client.createPersonInvitation({ label: str(input, "label"), maxUses: input.max_uses === undefined ? undefined : Number(input.max_uses), expiresAt: typeof input.expires_at === "string" ? input.expires_at : undefined, by: context.account?.user.id ?? null });
        await context.audit.write("change", changedBy(context), { operation: "operator_create_person_invitation", target: made.data.id, detail: `${made.data.max_uses}` });
        return made.data;
      } catch (error) {
        if (error instanceof PersonInvitationRefused) throw new ApiError(400, error.message);
        throw error;
      }
    },
  },
  {
    name: "operator_revoke_person_invitation",
    description: "Operator: withdraw a link for new people. It stops at once. People who already came through it keep their accounts.",
    method: "DELETE",
    path: "/operator/invitations/{id}",
    output: "Deleted",
    input: object({ id: text("Invitation id, from operator_list_person_invitations") }, ["id"]),
    operator: true,
    needs: "invite_people",
    run: async (context, input) => {
      if (!(await operator(context).revokePersonInvitation(str(input, "id"))).data) throw new ApiError(404, "Invitation not found, or already withdrawn");
      await context.audit.write("change", changedBy(context), { operation: "operator_revoke_person_invitation", target: str(input, "id"), detail: "revoked" });
      return { deleted: true };
    },
  },
  {
    name: "operator_list_trusted_apps",
    description: "Operator: the apps this instance trusts. Someone who signs in to one isn't asked for a spending limit, and the app can read their name and email.",
    method: "GET",
    path: "/operator/trusted-apps",
    output: ["TrustedApp"],
    input: object({}),
    operator: true,
    run: async (context) => {
      operator(context);
      return context.trustedApps.list();
    },
  },
  {
    name: "operator_trust_app",
    description: "Operator: trust an app you run that signs people in with this instance. No other app can sign people in. They go straight in without being asked, so never add one someone else runs. It is known by the full address its people are sent back to after they sign in. People already signed in to it sign in again for this to count.",
    method: "POST",
    path: "/operator/trusted-apps",
    output: "TrustedApp",
    input: object({ name: text("What the sign-in page calls it, 1 to 60 characters"), redirect_uri: text("Where the app has people sent back to, exactly as it asks for it") }, ["name", "redirect_uri"]),
    operator: true,
    needs: "manage_keys",
    run: async (context, input) => {
      operator(context);
      try {
        return await context.trustedApps.add(changedBy(context), { name: str(input, "name"), redirectUri: str(input, "redirect_uri") });
      } catch (cause) {
        if (cause instanceof Error && cause.name === "TrustedAppRefused") throw new ApiError(400, cause.message);
        throw cause;
      }
    },
  },
  {
    name: "operator_stop_trusting_app",
    description: "Operator: stop trusting an app. Everyone signed in to it is signed out of it at once, and nobody can sign in to it until it is added again.",
    method: "DELETE",
    path: "/operator/trusted-apps/{id}",
    output: "Deleted",
    input: object({ id: text("App id, from operator_list_trusted_apps") }, ["id"]),
    operator: true,
    needs: "manage_keys",
    run: async (context, input) => {
      operator(context);
      if (!await context.trustedApps.remove(changedBy(context), str(input, "id"))) throw new ApiError(404, "App not found");
      return { deleted: true };
    },
  },
  {
    name: "operator_list_team_agents",
    description: "Operator: the agents on the team, each with who added it, whether it is paused, when its key expires, when it was last used and the last thing it was refused.",
    method: "GET",
    path: "/operator/team-agents",
    output: ["TeamAgent"],
    input: object({}),
    operator: true,
    run: async (context) => {
      operator(context);
      return context.teamAgents.list();
    },
  },
  {
    name: "operator_add_team_agent",
    description: "Operator: put an agent on the team. It can see how the instance is doing, and asks a person before it changes anything. Answers with its key, which is shown only now.",
    method: "POST",
    path: "/operator/team-agents",
    output: "NewTeamAgent",
    input: object({ name: text("What to call it, 1 to 40 characters"), days: AGENT_KEY_DAYS_INPUT }, ["name"]),
    operator: true,
    needs: "manage_team",
    run: async (context, input) => {
      operator(context);
      try {
        return await context.teamAgents.add(changedBy(context), str(input, "name"), agentKeyDays(input));
      } catch (cause) {
        if (cause instanceof Error && cause.name === "TeamAgentRefused") throw new ApiError(400, cause.message);
        throw cause;
      }
    },
  },
  {
    name: "operator_set_team_agent_status",
    description: "Operator: pause an agent on the team, so its key is refused from its next request, or let it work again.",
    method: "POST",
    path: "/operator/team-agents/{id}/status",
    output: "TeamAgent",
    input: object({ id: text("Agent id, from operator_list_team_agents"), status: { enum: ["active", "paused"] } }, ["id", "status"]),
    operator: true,
    needs: "manage_team",
    run: async (context, input) => {
      operator(context);
      if (input.status !== "active" && input.status !== "paused") throw new ApiError(400, "status is active or paused.");
      return found(await context.teamAgents.setPaused(changedBy(context), str(input, "id"), input.status === "paused"), "Agent");
    },
  },
  {
    name: "operator_set_team_agent_permissions",
    description: "Operator: choose what an agent on the team may do about each kind of change: ask a person first, make it itself up to a daily limit, or never. Kinds left out stay as they are. It counts from its next request.",
    method: "POST",
    path: "/operator/team-agents/{id}/permissions",
    output: "TeamAgent",
    input: object({ id: text("Agent id, from operator_list_team_agents"), permissions: { type: "array", maxItems: PERMISSION_KINDS.length, items: { type: "object", properties: { kind: { enum: [...PERMISSION_KINDS] }, mode: { enum: ["asks", "own", "never"] }, per_day: { type: ["number", "null"], description: PERMISSION_LIMITS } }, required: ["kind", "mode"] }, description: "What it may do about each kind" } }, ["id", "permissions"]),
    operator: true,
    needs: "manage_team",
    run: async (context, input) => {
      operator(context);
      return found(await context.teamAgents.setPermissions(changedBy(context), str(input, "id"), agentPermissions(input)), "Agent");
    },
  },
  {
    name: "operator_replace_team_agent_key",
    description: "Operator: give an agent on the team a new key. The old one stops working at once. Answers with the new key, which is shown only now.",
    method: "POST",
    path: "/operator/team-agents/{id}/key",
    output: "NewTeamAgent",
    input: object({ id: text("Agent id, from operator_list_team_agents"), days: AGENT_KEY_DAYS_INPUT }, ["id"]),
    operator: true,
    needs: "manage_team",
    run: async (context, input) => {
      operator(context);
      return found(await context.teamAgents.replaceKey(changedBy(context), str(input, "id"), agentKeyDays(input)), "Agent");
    },
  },
  {
    name: "operator_remove_team_agent",
    description: "Operator: take an agent off the team. Its key stops working at once.",
    method: "DELETE",
    path: "/operator/team-agents/{id}",
    output: "Deleted",
    input: object({ id: text("Agent id, from operator_list_team_agents") }, ["id"]),
    operator: true,
    needs: "manage_team",
    run: async (context, input) => {
      operator(context);
      if (!await context.teamAgents.remove(changedBy(context), str(input, "id"))) throw new ApiError(404, "Agent not found");
      return { deleted: true };
    },
  },
  {
    name: "operator_list_service_alerts",
    description: "Operator: what was wrong with the service, newest first: each with when it started and when it was right again. What is wrong now has no end.",
    method: "GET",
    path: "/operator/service-alerts",
    output: ["ServiceAlert"],
    input: object({ status: { enum: ["open", "ended"], description: "Leave out for both" } }),
    operator: true,
    run: async (context, input) => {
      operator(context);
      if (input.status !== undefined && input.status !== "open" && input.status !== "ended") throw new ApiError(400, "status is open or ended.");
      return context.serviceAlerts.list(input.status);
    },
  },
  {
    name: "operator_list_findings",
    description: "Operator: what the agents on the team found wrong and posted, newest first: each with the agent's name, its own words, and whether someone closed it.",
    method: "GET",
    path: "/operator/findings",
    output: ["AgentFinding"],
    input: object({ status: { enum: ["open", "closed"], description: "Leave out for both" } }),
    operator: true,
    run: async (context, input) => {
      operator(context);
      if (input.status !== undefined && input.status !== "open" && input.status !== "closed") throw new ApiError(400, "status is open or closed.");
      return context.findings.list(input.status);
    },
  },
  {
    name: "operator_post_finding",
    description: "For an agent on the team: tell the team about something wrong, and propose the change that would put it right, if there is one. It is shown in the console, and its title goes to whoever the team's alerts reach. Post a problem once: one with the title of an open finding is refused.",
    method: "POST",
    path: "/operator/findings",
    output: "AgentFinding",
    input: object({ title: text("What is wrong, in one line of up to 140 characters, with no web address in it"), detail: text("Since when, how many jobs or accounts it reaches, the likely cause, what you checked and what you would do about it. Plain text, up to 2,000 characters") ,
      change: { enum: [...AGENT_CHANGES], description: "To propose a change: the one you want made. A person approves or declines it, unless an owner let you make this kind yourself: then it is made now, and decision says made. Leave out to only tell" },
      target: text("With change: what it is made to. A model's app, an account's actor_id or a job's id"),
      amount: { type: "number", description: "With add_credit, US dollars. With set_markup, the multiple" },
    }, ["title", "detail"]),
    operator: true,
    run: async (context, input) => {
      operator(context);
      if (!context.teamAgent) throw new ApiError(403, "Only an agent on the team posts what it found.", "team_agent_required");
      try {
        const posted = found(await context.findings.post(context.teamAgent.id, { title: str(input, "title"), detail: str(input, "detail") }, input.change === undefined ? undefined : { change: input.change, target: input.target, amount: input.amount, client: operator(context) }), "Agent");
        // One it made itself needs nobody. It is under Done on Alerts, and on the record.
        if (!posted.closed_at) context.alerts.agentFound(posted);
        return posted;
      } catch (cause) {
        if (cause instanceof Error && cause.name === "FindingRefused") {
          const code = (cause as Error & { code: string }).code;
          throw new ApiError(code.startsWith("invalid_") ? 400 : code === "finding_limit" ? 429 : code === "change_not_allowed" ? 403 : 409, cause.message, code);
        }
        throw cause;
      }
    },
  },
  {
    name: "operator_cancel_job",
    description: "Operator: cancel a job that is still waiting for a runner. It costs nothing, and whoever asked for it can ask again. One a runner has taken can't be cancelled. An agent on the team takes the job first, and cancels only one that has waited 10 minutes, up to its limit for the day.",
    method: "POST",
    path: "/operator/jobs/{id}/cancel",
    output: "EngineJob",
    input: object({ id: text("Job id, from operator_list_jobs") }, ["id"]),
    operator: true,
    needs: "cancel_job",
    run: async (context, input) => {
      const client = operator(context);
      const job = found((await client.listJobs(JOBS_WINDOW)).data.find((entry) => entry.id === str(input, "id")) ?? null, "Job");
      try {
        const ended = context.teamAgent ? found(await context.jobCancels.cancel(context.teamAgent.id, job), "Agent") : (await client.cancelJob(job.id)).data;
        if (!ended.cancelled || !ended.job) throw new ApiError(409, "This job isn't waiting any more, so it wasn't cancelled.", "job_not_waiting");
        return ended.job;
      } catch (cause) {
        if (cause instanceof Error && cause.name === "CancelRefused") {
          const code = (cause as Error & { code: string }).code;
          throw new ApiError(code === "cancel_limit" ? 429 : 409, cause.message, code);
        }
        throw cause;
      }
    },
  },
  {
    name: "operator_list_job_claims",
    description: "Operator: the jobs the agents on the team are looking into now: each with the agent's name and when it lapses.",
    method: "GET",
    path: "/operator/job-claims",
    output: ["AgentJobClaim"],
    input: object({}),
    operator: true,
    run: async (context) => {
      operator(context);
      return context.jobClaims.list();
    },
  },
  {
    name: "operator_claim_job",
    description: "For an agent on the team: take a job before looking into it, so no other agent does at the same time. It is yours for 30 minutes. Call again to keep it for longer. One another agent has is refused, with who has it and until when.",
    method: "POST",
    path: "/operator/job-claims/{id}",
    output: "AgentJobClaim",
    input: object({ id: text("Job id, from operator_list_jobs") }, ["id"]),
    operator: true,
    run: async (context, input) => {
      const client = operator(context);
      if (!context.teamAgent) throw new ApiError(403, "Only an agent on the team takes a job this way.", "team_agent_required");
      const job = found((await client.listJobs(JOBS_WINDOW)).data.find((entry) => entry.id === str(input, "id")) ?? null, "Job");
      try {
        return found(await context.jobClaims.claim(context.teamAgent.id, job.id), "Agent");
      } catch (cause) {
        if (cause instanceof Error && cause.name === "ClaimRefused") {
          const code = (cause as Error & { code: string }).code;
          throw new ApiError(code === "job_held" ? 409 : 429, cause.message, code);
        }
        throw cause;
      }
    },
  },
  {
    name: "operator_release_job",
    description: "For an agent on the team: let go of a job you took, once you are done with it, so another agent can take it.",
    method: "DELETE",
    path: "/operator/job-claims/{id}",
    input: object({ id: text("Job id, from operator_list_job_claims") }, ["id"]),
    operator: true,
    run: async (context, input) => {
      operator(context);
      if (!context.teamAgent) throw new ApiError(403, "Only an agent on the team lets go of a job.", "team_agent_required");
      return { released: await context.jobClaims.release(context.teamAgent.id, str(input, "id")) };
    },
  },
  {
    name: "operator_approve_proposal",
    description: "Operator: approve the change an agent on the team proposed with what it found. The change is made at once, as yours, so your role has to allow it. One that doesn't go through waits as before. To decline it, close the finding.",
    method: "POST",
    path: "/operator/findings/{id}/approve",
    output: "AgentFinding",
    input: object({ id: text("Finding id, from operator_list_findings") }, ["id"]),
    operator: true,
    needs: "close_finding",
    run: async (context, input) => {
      const client = operator(context);
      const { id, proposal } = found(await context.findings.find(str(input, "id")), "Finding");
      if (!proposal) throw new ApiError(409, "This finding proposes no change, so there is nothing to approve.", "nothing_to_approve");
      if (!context.can(PROPOSALS[proposal.change].needs)) throw roleRefused();
      // Approving is an everyday change, but it asks for whatever making the change itself would.
      if (context.signInStale && needsRecentSignIn(PROPOSALS[proposal.change].needs)) throw new ApiError(403, SIGN_IN_AGAIN, "sign_in_again");
      const approved = await context.findings.approve(changedBy(context), id, client);
      if (!approved.ok) throw new ApiError(409, approved.error, "not_approved");
      return approved.finding;
    },
  },
  {
    name: "operator_close_finding",
    description: "Operator: close something an agent on the team found, once it is dealt with or isn't worth acting on. Closing one that proposes a change declines the change. It is done for everyone, and moves to Done on Alerts.",
    method: "POST",
    path: "/operator/findings/{id}/close",
    output: "AgentFinding",
    input: object({ id: text("Finding id, from operator_list_findings") }, ["id"]),
    operator: true,
    needs: "close_finding",
    run: async (context, input) => {
      operator(context);
      return found(await context.findings.close(changedBy(context), str(input, "id")), "Finding");
    },
  },
  {
    name: "operator_add_operator",
    description: "Operator: put someone who already has an account on the team, with a role. Someone already on it keeps the higher of the two roles.",
    method: "POST",
    path: "/operator/team",
    output: "TeamOperator",
    input: object({ user_id: text("The person's id, from operator_list_users"), role: { enum: [...TEAM_ROLES] } }, ["user_id", "role"]),
    operator: true,
    needs: "manage_team",
    run: async (context, input) => {
      const client = operator(context);
      const role = teamRole(input);
      const actor = found((await client.listActors()).data.find((entry) => entry.actor_id === str(input, "user_id")) ?? null, "User");
      // Their email isn't known here; the name and email are kept from their own next sign-in.
      return context.team.add(changedBy(context), { userId: actor.actor_id, name: actor.name ?? actor.label ?? actor.actor_id, email: null }, role);
    },
  },
  {
    name: "operator_set_operator_role",
    description: "Operator: change someone's role on the team. `none` takes the console away from them and nothing else. Refused for the last owner, and for someone the identity provider makes an operator.",
    method: "PATCH",
    path: "/operator/team/{user_id}",
    output: "Done",
    input: object({ user_id: text("The person's id, from operator_list_team"), role: { enum: [...TEAM_ROLES, "none"] } }, ["user_id", "role"]),
    operator: true,
    needs: "manage_team",
    run: async (context, input) => {
      operator(context);
      const userId = str(input, "user_id");
      teamChanged(input.role === "none" ? await context.team.takeRole(changedBy(context), userId) : await context.team.setRole(changedBy(context), userId, teamRole(input)));
      return { ok: true };
    },
  },
  {
    name: "operator_remove_operator",
    description: "Operator: take someone off the team, or leave it yourself. Their console stops on their next request, on the web and on their phones, and so do the API keys they made for themselves and the agents they connected. Shared keys go on working, and their account stays. Refused for the last owner.",
    method: "DELETE",
    path: "/operator/team/{user_id}",
    output: "Deleted",
    input: object({ user_id: text("The person's id, from operator_list_team") }, ["user_id"]),
    operator: true,
    // Anyone may leave; taking someone else off is checked below.
    needs: "self",
    run: async (context, input) => {
      operator(context);
      if (str(input, "user_id") !== context.account?.user.id && !context.can("manage_team")) throw roleRefused();
      teamChanged(await context.team.remove(changedBy(context), str(input, "user_id")));
      return { deleted: true };
    },
  },
  {
    name: "operator_list_audit",
    description: "Operator: the console's record, newest first: every change made on the web, a phone or the API, with who made it, and what the team's phones did, were refused and were told. The newest 10,000 changes and 2,000 other entries are kept.",
    method: "GET",
    path: "/operator/audit",
    output: ["OperatorAuditEntry"],
    input: object({
      limit: { type: "number", default: 100 },
      only: { enum: ["changes", "phones"], description: "changes: only what was changed. phones: only what the team's phones did. Without it, everything." },
      kind: { enum: [...ACTIVITY_KINDS_READ], description: "Only changes to one sort of thing. service is models, jobs, GPU operators and reports." },
      user_id: text("Only this person's or agent's entries"),
      from: text("Only entries written at or after this moment, ISO 8601"),
      until: text("Only entries written before this moment, ISO 8601"),
      before: text("The id of the last entry you have, for the ones before it"),
    }),
    operator: true,
    run: async (context, input) => {
      operator(context);
      const kind = ACTIVITY_KINDS_READ.find((one) => one === input.kind);
      if (input.kind !== undefined && !kind) throw new ApiError(400, `kind must be one of ${ACTIVITY_KINDS_READ.join(", ")}.`, "invalid_request");
      if (kind && input.only === "phones") throw new ApiError(400, "kind narrows changes, so it can't go with only=phones.", "invalid_request");
      const only = kind ? "changes" : input.only === "changes" || input.only === "phones" ? input.only : undefined;
      const [from, until] = [momentGiven(input, "from"), momentGiven(input, "until")];
      return context.audit.list(Math.trunc(Number(input.limit)) || 100, {
        ...(only ? { only } : {}),
        ...(typeof input.user_id === "string" ? { userIds: [input.user_id] } : {}),
        ...(kind ? { operations: operationsOf([kind]) } : {}),
        ...(from ? { from } : {}),
        ...(until ? { until } : {}),
        ...(typeof input.before === "string" ? { before: input.before } : {}),
      });
    },
  },
];

/** Failures in the last hour at or above this are worth an operator's attention. */
export const FAILING_JOBS = 5;
/**
 * A job that has waited this long, in seconds, is worth an operator's attention. The api-client's own figure,
 * said again: this file is also read to generate the phones' models, where it can import types alone.
 */
export const LONG_WAIT_S = 10 * 60;
/** Cost sync older than this is late. */
const COST_SYNC_LATE_MS = 2 * 3600_000;

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * The sentences Status gives the things an operator's phone can be alerted to. Alerts are built from these
 * and nothing else, so a notification, the phone's Status screen and the web console say the same words.
 */
export const ATTENTION = {
  engineNotReady: "The engine isn't ready",
  jobsFailing: (failed: number) => `${plural(failed, "job", "jobs")} failed in the last hour`,
  jobsWaiting: (minutes: number) => `The oldest job has waited ${plural(minutes, "minute", "minutes")}`,
  fundsLow: "Funds are running low",
  fundsOut: "Funds have run out and jobs have stopped",
  reportsWaiting: (waiting: number) => (waiting === 1 ? "1 report is waiting" : `${waiting} reports are waiting`),
} as const;

/** How many of these jobs failed in the hour before `now`. One someone cancelled while it waited didn't fail. */
export const failedInLastHour = (jobs: EngineJob[], now: number): number => jobs.filter((job) => job.state === "failed" && job.failure?.reason !== "cancelled" && now - Date.parse(job.created_at) < 3600_000).length;

/** The widest list of jobs the engine is asked for when counting failures. */
export const FAILURES_WINDOW = JOBS_WINDOW;

/** What the service was found to be like. Null for anything that couldn't be read, or wasn't this time. */
export interface ServiceReading {
  health: EngineHealth | null;
  jobs: EngineJob[] | null;
  funds: SpendStanding | null;
  /** How many reports are waiting. */
  waiting: number;
}

/**
 * What is wrong, most pressing first. It is decided here, so Status, the phones and the console's alerts agree. Of
 * what couldn't be read nothing is said.
 */
export function attentionIn({ health, jobs, funds, waiting }: ServiceReading, now: number): OperatorAttention[] {
  const attention: OperatorAttention[] = [];
  const failedLastHour = jobs ? failedInLastHour(jobs, now) : 0;
  const failing = () => {
    if (failedLastHour >= FAILING_JOBS) attention.push({ kind: "jobs_failing", message: ATTENTION.jobsFailing(failedLastHour), count: failedLastHour, opens: "jobs" });
  };
  if (!health) failing();
  else {
    const syncedAgo = health.cost_sync_at ? now - Date.parse(health.cost_sync_at) : null;
    if (!health.ready) attention.push({ kind: "engine_not_ready", message: ATTENTION.engineNotReady, count: null, opens: "status" });
    if (!health.discovery_fresh) attention.push({ kind: "discovery_stale", message: "Discovery is out of date", count: null, opens: "status" });
    if (health.cost_sync_error || syncedAgo === null || syncedAgo > COST_SYNC_LATE_MS) {
      const hours = syncedAgo === null ? null : Math.floor(syncedAgo / 3600_000);
      attention.push({ kind: "costs_not_synced", message: hours === null ? "Costs have never synced" : hours < 1 ? "Cost sync is failing" : `Costs haven't synced for ${hours} h`, count: hours, opens: "status" });
    }
    failing();
    if (health.oldest_queued_s !== null && health.oldest_queued_s >= LONG_WAIT_S) {
      const minutes = Math.floor(health.oldest_queued_s / 60);
      attention.push({ kind: "jobs_waiting", message: ATTENTION.jobsWaiting(minutes), count: minutes, opens: "jobs" });
    }
  }
  // Before anything is put in nothing has run out: adding the first funds is asked for on the web.
  if (funds && funds.funded_usd > 0 && funds.state !== "active") attention.push({ kind: "funds_low", message: funds.state === "blocked" ? ATTENTION.fundsOut : ATTENTION.fundsLow, count: null, opens: "status" });
  if (waiting > 0) attention.push({ kind: "reports_waiting", message: ATTENTION.reportsWaiting(waiting), count: waiting, opens: "reports" });
  return attention;
}

/** What the Status screen shows. */
async function status(client: OperatorClient, role: OperatorRole, waiting: number, readFunds: Context["funds"], operator: OperatorStatus["operator"], now: number = Date.now()): Promise<OperatorStatus> {
  const [health, overview, jobs, funds] = await Promise.all([client.getEngineHealth(), client.getOverview(1), client.listJobs(JOBS_WINDOW), readFunds()]);
  const service = health.data;
  return {
    checked_at: new Date(now).toISOString(),
    role,
    operator,
    attention: attentionIn({ health: service, jobs: jobs.data, funds, waiting }, now),
    today: { active_users: overview.data.active_users, jobs: overview.data.jobs_today, failed: overview.data.jobs_failed_today, revenue_usd: overview.data.revenue_usd, wholesale_usd: overview.data.wholesale_usd, margin_usd: overview.data.margin_usd, revenue_estimated: overview.data.revenue_estimated },
    service: { engine_ready: service.ready, discovery_fresh: service.discovery_fresh, discovery_observed_at: service.discovery_observed_at, cost_sync_at: service.cost_sync_at, cost_sync_error: service.cost_sync_error, running_jobs: service.running_jobs, queued_jobs: service.queued_jobs, oldest_queued_s: service.oldest_queued_s, engine_version: service.version },
  };
}

function message(input: Record<string, unknown>) {
  return {
    text: str(input, "text"),
    app: typeof input.app === "string" && input.app ? input.app : null,
    aspect: (input.aspect as "16:9" | "9:16" | "1:1" | undefined) ?? "16:9",
    duration_seconds: typeof input.duration_seconds === "number" ? input.duration_seconds : 5,
    ...(Array.isArray(input.attachment_ids) ? { attachment_ids: input.attachment_ids.map(String) } : {}),
    ...(typeof input.agent_model === "string" && input.agent_model ? { agent_model: input.agent_model } : {}),
    ...(typeof input.character_slug === "string" && input.character_slug ? { character_slug: input.character_slug } : {}),
    ...(memoriesFrom(input.memories).length > 0 ? { memories: memoriesFrom(input.memories) } : {}),
  };
}

/**
 * What new accounts start with, in the sentence the web console's Funding page uses, without its "choose another":
 * a phone reads this and changes nothing.
 */
export function describeNewAccounts(start: NewAccounts | null, grants: ReadonlyArray<{ id: string; label: string }>, live: boolean): NewAccountsStart {
  const grant = start ? grants.find((entry) => entry.id === start.grantId) : undefined;
  if (start && grant) return { grant_id: grant.id, summary: "Each new person starts with $" + Number(start.allowance.amount).toFixed(2) + " from " + grant.label + ".", live };
  return { grant_id: null, summary: start ? "The fund the starting budget came from is gone, so people who join can't run jobs." : "No starting budget is set, so people who join can't run jobs.", live };
}

/** The most of a conversation a message carries, and the most of each entry: the web sends no more. */
const HISTORY_ENTRIES = 16;
const HISTORY_ENTRY_CHARS = 2000;
const HISTORY_ENTRY_ATTACHMENTS = 10;

/** What a device kept of a conversation, sent with a message. Anything that isn't an entry is left out. */
function history(input: Record<string, unknown>): { history?: HistoryEntry[] } {
  if (!Array.isArray(input.history)) return {};
  const entries = input.history.flatMap((entry): HistoryEntry[] => {
    if (entry === null || typeof entry !== "object") return [];
    const { id, role, text: words, attachment_ids: attached, created_at } = entry as Record<string, unknown>;
    if (typeof id !== "string" || (role !== "user" && role !== "agent") || typeof words !== "string" || !words || typeof created_at !== "string") return [];
    const ids = Array.isArray(attached) ? attached.filter((item): item is string => typeof item === "string").slice(0, HISTORY_ENTRY_ATTACHMENTS) : [];
    return [{ id, role, text: words.slice(0, HISTORY_ENTRY_CHARS), ...(ids.length > 0 ? { attachment_ids: ids } : {}), created_at }];
  });
  return entries.length > 0 ? { history: entries.slice(-HISTORY_ENTRIES) } : {};
}

/**
 * The console session's own plumbing on a phone: enrolling, unlocking, asking for a nonce, signing out. They
 * aren't operator operations (the proof of who is asking is the session itself), and the native clients get
 * them in their operator client, beside the operator operations marked for phones.
 */
export const OPERATOR_SESSION_OPERATIONS: readonly string[] = ["create_operator_device_session", "delete_operator_device_session", "create_operator_challenge", "unlock_operator_device_session"];

/** Finds the operation for a REST request and extracts its path inputs. */
export function matchOperation(method: string, segments: string[]): { operation: Operation; params: Record<string, string> } | null {
  for (const operation of OPERATIONS) {
    if (operation.method !== method) continue;
    const pattern = operation.path.split("/").filter(Boolean);
    if (pattern.length !== segments.length) continue;
    const params: Record<string, string> = {};
    const matches = pattern.every((part, index) => {
      const segment = segments[index] as string;
      if (part.startsWith("{")) {
        params[part.slice(1, -1)] = decodeURIComponent(segment);
        return true;
      }
      return part === segment;
    });
    if (matches) return { operation, params };
  }
  return null;
}
