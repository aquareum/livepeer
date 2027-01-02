import { listedApp, modelOf } from "@livepeer/config/session-apps";

import { dateIn, hereZone, lastDays, rangeBefore, stepsOf } from "../calendar";
import { isMockOnly } from "../data-sources";
import { listOfferingsLive } from "../live/engine";
import { ApiKeyRefused, CONSOLE_CHAT_ACCOUNT, type ApiKeys, type BoundsChange, type PersonApiKey, type SharedApiKey } from "../api-keys";
import { createBuilderAccess, type BuilderKeyStore } from "../builder-access";
import { createSharedKeys, type SharedKeys } from "../shared-keys";
import type { CustomerCosts, CustomerJobStore } from "../customer-jobs";
import type { NewPersonInvitationInput, PersonInvitations } from "../person-invitations";
import { listPeopleStoredKeys, revokePersonStoredKey, setStoredKeyRules } from "../mock/account";
import type { KeyNotices, KeyNoticesState, NoticeResult } from "../key-notices";
import type { KeyRules } from "../key-rules";
import { mockCustomerJobs, mockKeyNotices, mockSharedKeys } from "../mock/shared-keys";
import { MOCK_OFFERINGS } from "../mock/offerings";
import { latency } from "../mock/store";
import type { Sourced } from "../index";
import { EngineError } from "../live/engine";
import { SESSION_FOR_S } from "../generation/session";
import type { GenerationStore } from "../generation/store";
import type { MediaStore } from "../media";
import { USUAL_PRICING, type MarkupRule, type Money, type PaymentProvider, type Workspace, type WorkspaceMember, type WorkspaceRole } from "../provider/types";
import { memberLimit, memberLimits, type MemberLimit } from "../workspace-limits";
import type { WorkspaceJobStore } from "../workspace-jobs";
import { isJustThem } from "../workspaces";
import type { DataSource, NewPersonInvitation, Offering, PersonInvitation } from "../types";
import { tellApart, type Customers } from "./costs";
import { ranMs, wasCancelled } from "./jobs";
import { read, write, type OperatorEngine } from "./live";
import { mockServerLogs, troublesIn, type Trouble } from "./server-logs";
import {
  ALL_SAMPLE_JOBS,
  mockActors,
  mockCancelJob,
  mockJobDetail,
  mockTally,
  setMockActorStatus,
  mockBilling,
  mockCostSummary, mockCostsSince,
  mockHealth,
  mockIsBlocked,
  mockIssueKey,
  mockJobs,
  mockKeys,
  mockPayments,
  mockRefund,
  mockRevokeKey,
  mockRunners,
  mockSetBlocked,
  mockUpdateBilling,
} from "./mock";
import type {
  UnderWay,
  AccessKey,
  BillingSettings,
  CapabilitySetting,
  ComputeOperator,
  CostSummary,
  EngineHealth,
  EngineJob,
  EngineJobCost,
  GenerationTally,
  IssuableKeyKind,
  JobCancellation,
  KnownActor,
  ModelRecord,
  OperatorJobDetail,
  OperatorWorkspace,
  OperatorWorkspaceMember,
  OperatorWorkspaceDetail,
  MoneyRange,
  MoneySeries,
  OverviewStats,
  Payment,
  Runner,
  InstanceUpdates,
  UpdateDesk,
  UpdateProgress,
  RestartOutcome,
  RestartableProgram,
  ServerLog,
  ServerProgram,
  ServerRestarts,
  UncertainJob,
} from "./types";

export * from "./jobs";
export * from "./proposals";
export * from "./roles";
export * from "./server-logs";
export * from "./types";
export * from "./spend";
export * from "./costs";
export * from "./statements";
export type { OperatorEngine } from "./live";

/**
 * Which operator functions read the live engine. Reads use the reader token; writes use the
 * admin token. Everything else is mocked until the engine or provider supports it.
 */
export const OPERATOR_DATA_SOURCES = {
  getEngineHealth: "live",
  listOfferings: "live",
  listJobs: "live",
  getJobDetail: "live",
  listJobCosts: "live",
  listUncertainJobs: "live",
  cancelJob: "live",
  getGenerationTally: "live",
  getServerTroubles: "live",
  countUnderWay: "live",
  listRestartable: "live",
  restartProgram: "live",
  getUpdates: "live",
  installUpdate: "live",
  cancelUpdate: "live",
  countUpdateStops: "live",
  listActors: "live",
  listAccessKeys: "live",
  getCostSummary: "live",
  getSales: "live",
  getAccountCosts: "live",
  getCustomerCosts: "live",
  listJobCustomers: "live",
  listRunners: "live",
  issueAccessKey: "live",
  revokeAccessKey: "live",
  listPeopleApiKeys: "live",
  revokePersonApiKey: "live",
  setKeyRules: "live",
  listSharedApiKeys: "live",
  createSharedApiKey: "live",
  changeSharedApiKey: "live",
  replaceSharedApiKey: "live",
  revokeSharedApiKey: "live",
  listKeyNotices: "live",
  setKeyNotices: "live",
  removeKeyNotices: "live",
  testKeyNotices: "live",
  listPersonInvitations: "live",
  createPersonInvitation: "live",
  revokePersonInvitation: "live",
  setActorStatus: "live",
  getOverview: "mock",
  getMoneySeries: "mock",
  listComputeOperators: "mock",
  getModelRecord: "live",
  setComputeOperatorBlocked: "mock",
  listPayments: "mock",
  refundPayment: "mock",
  getBillingSettings: "mock",
  updateBillingSettings: "mock",
  getCapabilitySetting: "live",
  updateCapabilitySetting: "live",
  resetCapabilitySettings: "live",
  // Workspaces are the payment provider's; mocked until it has them (docs/workspaces.md).
  listWorkspaces: "mock",
  getWorkspace: "mock",
  setWorkspaceStatus: "mock",
  createCompanyWorkspace: "mock",
  addToWorkspace: "mock",
  removeFromWorkspace: "mock",
} as const;

/** How many of the newest jobs and sessions are looked through for those being made. */
const UNDER_WAY_OF = 500;
/** Longer than any job that isn't a session takes. */
const JOB_LASTS_MS = 2 * 3_600_000;
/** One that holds a session ends with it, and this leaves a minute to copy what it made. */
export const SESSION_LASTS_MS = (SESSION_FOR_S + 60) * 1000;

export interface ServerTroubles {
  troubles: Trouble[];
  /** The programs whose log was read, and those that should have answered and didn't. */
  read: ServerProgram[];
  silent: ServerProgram[];
}

export interface OperatorClient {
  readonly provider: PaymentProvider;
  getEngineHealth(): Promise<Sourced<EngineHealth>>;
  listOfferings(): Promise<Sourced<Offering[]>>;
  /** Newest first. With `before`, those asked for before that moment, which `jobPages` uses to read all of them. */
  listJobs(limit?: number, before?: string): Promise<Sourced<EngineJob[]>>;
  /** What a job cost, and what the instance's record says became of it. Never what it was asked for or made. */
  getJobDetail(id: string): Promise<Sourced<OperatorJobDetail>>;
  /**
   * What each of these jobs cost, by id, up to `JOB_COSTS_MAX` of them. The engine's list has no costs, so each
   * is a read of its own (R4). Null for one that couldn't be read.
   */
  listJobCosts(ids: ReadonlyArray<string>): Promise<Sourced<Record<string, EngineJobCost | null>>>;
  /** Jobs nobody can say the end of, newest first, with what each took: the operator's to decide about (G7). */
  listUncertainJobs(): Promise<Sourced<UncertainJob[]>>;
  /** Ends a job that is still waiting, which then costs nothing. One a runner has taken is left alone and handed back (G12). */
  cancelJob(id: string): Promise<Sourced<JobCancellation>>;
  /** What is waiting to be copied into a library, what was lost, and how much the libraries hold. */
  getGenerationTally(): Promise<Sourced<GenerationTally>>;
  /**
   * What the instance's own programs wrote that says something went wrong, the same thing once, with what is private taken out.
   * An Owner's to read: whoever builds the client gives it `serverLogs` for one, and nobody else.
   */
  getServerTroubles(programs?: ReadonlyArray<ServerProgram>): Promise<Sourced<ServerTroubles>>;
  /**
   * What a restart of the engine would end: what a GPU operator is making now, everyone's. With an engine that
   * doesn't answer, how many the instance itself started and hasn't seen the end of.
   */
  countUnderWay(): Promise<Sourced<UnderWay>>;
  /** The programs that can be started again from here. */
  listRestartable(): Promise<Sourced<ReadonlyArray<RestartableProgram>>>;
  /** Starts one again. The engine is refused while `countUnderWay` finds anything, by whoever asks: this doesn't look. */
  restartProgram(program: RestartableProgram): Promise<Sourced<RestartOutcome>>;
  /** Whether a newer version of the instance is ready, and where it is started. It starts nothing. */
  getUpdates(): Promise<Sourced<InstanceUpdates>>;
  /**
   * Asks the helper on the server to install the version `getUpdates` named. Refused for any other. It waits for what is being
   * made, unless told not to: then that is lost.
   */
  installUpdate(version: string, options?: { wait: boolean }): Promise<Sourced<UpdateProgress>>;
  /** How many videos and pictures are being made right now, which an update that doesn't wait would lose. */
  countUpdateStops(): Promise<Sourced<number>>;
  /** Calls off an update that nothing was changed for yet. Null when it is too late to. */
  cancelUpdate(): Promise<Sourced<UpdateProgress | null>>;
  listActors(): Promise<Sourced<KnownActor[]>>;
  setActorStatus(actorId: string, status: "active" | "paused"): Promise<Sourced<boolean>>;
  listAccessKeys(): Promise<Sourced<AccessKey[]>>;
  issueAccessKey(input: { actor_id: string; label: string; kind: IssuableKeyKind }): Promise<Sourced<{ key: AccessKey; token: string | null }>>;
  revokeAccessKey(keyId: string): Promise<Sourced<AccessKey | null>>;
  /**
   * The API keys people made on the Developers page, everyone's, newest first (`docs/api-keys.md`). They are
   * the instance's own and not the engine's, so no engine token is used. Never the key itself, which the
   * instance doesn't have.
   */
  /** With `workspaceId`, only those that spend from that workspace. */
  listPeopleApiKeys(workspaceId?: string): Promise<Sourced<PersonApiKey[]>>;
  /** Revokes a key someone made. Null when there is no such key. */
  revokePersonApiKey(id: string): Promise<Sourced<PersonApiKey | null>>;
  /** What everyone's own keys are held to, those there are and those to come. Shared keys aren't. Refuses with `ApiKeyRefused`. */
  setKeyRules(rules: KeyRules): Promise<Sourced<KeyRules>>;
  /**
   * The keys that belong to the instance and to no person, newest first, each with an account and a budget of
   * its own. Null where it can't make any: it has no engine account to give one, or no provider to give a budget.
   */
  listSharedApiKeys(): Promise<Sourced<SharedApiKey[] | null>>;
  /** Makes one, with a budget out of the funding. `madeBy` is who is making it. The full key is in the answer and nowhere else afterwards. Refuses with `ApiKeyRefused`. */
  createSharedApiKey(input: { label: string; budget: Money; madeBy: string } & BoundsChange): Promise<Sourced<SharedApiKey & { secret: string }>>;
  /** Changes when one ends and what it may run. Null when there is no such key at work. Refuses with `ApiKeyRefused`. */
  changeSharedApiKey(id: string, change: BoundsChange): Promise<Sourced<SharedApiKey | null>>;
  /** Puts a new key in the place of one, on the same account and budget. With `keepOld` the old one works for another day. */
  replaceSharedApiKey(id: string, keepOld: boolean): Promise<Sourced<(SharedApiKey & { secret: string }) | null>>;
  /** Revokes one and gives what is left of its budget back to the funding. Null when there is no such key. */
  revokeSharedApiKey(id: string): Promise<Sourced<SharedApiKey | null>>;
  /** Where each shared key's app is told that a generation has ended, by the key's id. Only the address's host is ever shown. */
  listKeyNotices(): Promise<Sourced<Record<string, KeyNoticesState>>>;
  /** Gives a shared key's app an address to be told at, with a new secret that is in the answer and nowhere else afterwards. Null when there is no such key at work. Refuses with `ApiKeyRefused`. */
  setKeyNotices(id: string, url: string): Promise<Sourced<{ state: KeyNoticesState; secret: string } | null>>;
  removeKeyNotices(id: string): Promise<Sourced<boolean>>;
  /** Sends the address a test now. */
  testKeyNotices(id: string): Promise<Sourced<NoticeResult>>;
  /** The links that let new people make an account, each with who came through it. Empty on an instance that keeps none. */
  listPersonInvitations(): Promise<Sourced<PersonInvitation[]>>;
  /** Makes a link that admits up to `maxUses` new people. Its path is in the answer and nowhere else afterwards. */
  createPersonInvitation(input: NewPersonInvitationInput): Promise<Sourced<NewPersonInvitation>>;
  /** Withdraws a link. False when there is no such link, or it was withdrawn before. */
  revokePersonInvitation(id: string): Promise<Sourced<boolean>>;
  /** What everything run cost, over the last so many days or between two moments. */
  getCostSummary(over: number | CostWindow): Promise<Sourced<CostSummary>>;
  /**
   * The same costs (`all`) told apart: `sold` is what customers ran, and `own` what the instance ran for itself, its team
   * and its shared keys, which earns nothing. All of it is `sold` on an instance that says nothing of who its
   * customers are. `unread` is how many accounts couldn't be read, whose costs are then on the wrong side.
   */
  getSales(days: number): Promise<Sourced<{ all: CostSummary; sold: CostSummary; own: CostSummary; unread: number }>>;
  /**
   * The same for each of these accounts, by id, up to `ACCOUNT_COSTS_MAX` of them. The engine doesn't group costs
   * by account, so each is a read of its own (R4). Null for one that couldn't be read.
   */
  getAccountCosts(ids: ReadonlyArray<string>, over: number | CostWindow): Promise<Sourced<Record<string, CostSummary | null>>>;
  /** What each customer cost that an app named over a shared key, across every key. Kept by the instance, since the engine can't say (R10). */
  getCustomerCosts(between: { from: Date; until: Date }): Promise<Sourced<CustomerCosts>>;
  /** The app's own id for who each of these jobs was for, by job. One that named nobody is left out. */
  listJobCustomers(jobIds: ReadonlyArray<string>): Promise<Sourced<Record<string, string>>>;
  listRunners(app: string): Promise<Sourced<Runner[]>>;
  /** Today, and a series of that many days ending today, where whoever is asking is. Each day is one read of the engine's costs. */
  getOverview(days?: number): Promise<Sourced<OverviewStats>>;
  /** What was earned and paid, by the hour for today, by the month for a year and by the day between. Each step that has begun is one read of the engine's costs. */
  getMoneySeries(range: MoneyRange): Promise<Sourced<MoneySeries>>;
  listComputeOperators(): Promise<Sourced<ComputeOperator[]>>;
  /** How one model has done for this instance, from its recent jobs: how often it worked, how long it took and who ran it. */
  getModelRecord(app: string): Promise<Sourced<ModelRecord>>;
  setComputeOperatorBlocked(orchestratorUrl: string, blocked: boolean): Promise<Sourced<boolean>>;
  listPayments(): Promise<Sourced<Payment[]>>;
  refundPayment(id: string): Promise<Sourced<Payment | null>>;
  getBillingSettings(): Promise<Sourced<BillingSettings>>;
  updateBillingSettings(patch: Partial<BillingSettings>): Promise<Sourced<BillingSettings>>;
  getCapabilitySetting(app: string): Promise<Sourced<CapabilitySetting>>;
  updateCapabilitySetting(app: string, patch: Partial<Omit<CapabilitySetting, "app">>): Promise<Sourced<CapabilitySetting>>;
  /** Puts every capability back as the instance was deployed with it: what the console changed is forgotten. */
  resetCapabilitySettings(): Promise<Sourced<boolean>>;
  /**
   * Workspaces with their owner, plan and budget: the company's own first, then by name. One that someone was given when
   * they arrived, and is alone in, is left out (`isJustThem`). Empty when the provider has no workspaces. `search` matches
   * a workspace's name and id, and its people's names and emails.
   */
  listWorkspaces(search?: string): Promise<Sourced<OperatorWorkspace[]>>;
  getWorkspace(id: string): Promise<Sourced<OperatorWorkspaceDetail | null>>;
  /** Suspends or resumes a workspace. Its members' own accounts are untouched. */
  setWorkspaceStatus(id: string, status: Workspace["status"]): Promise<Sourced<OperatorWorkspace>>;
  /** Another workspace of the company's own, which the instance pays for. It starts with nothing to spend. */
  createCompanyWorkspace(name: string, ownerId: string): Promise<Sourced<Workspace>>;
  /** The most someone on the team may spend a month in one of its workspaces, in dollars. Null takes it away. */
  setMemberLimit(id: string, userId: string, usd: number | null): Promise<Sourced<OperatorWorkspaceMember["limit"]>>;
  /** Puts someone on the team in one of the company's workspaces, or changes their part in it. */
  addToWorkspace(id: string, person: { id: string; name: string; email?: string | null }, role: WorkspaceRole): Promise<Sourced<WorkspaceMember>>;
  removeFromWorkspace(id: string, userId: string): Promise<Sourced<true>>;
}

/**
 * Where a capability's settings live: whether it's offered and its markup. The app keeps
 * them over the instance config it was deployed with, which is what users are served and charged from, so a
 * change made in the console is what users get.
 */
export interface CapabilityStore {
  /** What holds for an app. One size of a model takes what is set for the model. */
  read(app: string): Omit<CapabilitySetting, "app">;
  /** Changes a capability's settings, or a model's with every size of it. Refuses a markup below 1. */
  write(app: string, patch: Partial<Omit<CapabilitySetting, "app">>): Promise<void>;
  /** Forgets every change made here, so each capability is as the instance was deployed with it. */
  reset(): Promise<void>;
}

/** One size's own settings once its model's are changed: the same fields are given up, so the model's hold. */
export const giveWay = <T extends Partial<Omit<CapabilitySetting, "app">>>(own: T, patch: Partial<Omit<CapabilitySetting, "app">>): T => ({
  ...own,
  ...(patch.enabled === undefined ? {} : { enabled: true }),
  ...(patch.markup === undefined ? {} : { markup: null }),
});

/** Capability settings held in memory, for tests and for clients with nowhere to save them. */
export function memoryCapabilityStore(initial: Record<string, Partial<Omit<CapabilitySetting, "app">>> = {}): CapabilityStore {
  const settings = new Map(Object.entries(initial));
  return {
    async reset() {
      settings.clear();
      for (const [app, setting] of Object.entries(initial)) settings.set(app, setting);
    },
    read(app) {
      const [own, model] = [settings.get(app), settings.get(modelOf(app))];
      return { enabled: (own?.enabled ?? true) && (model?.enabled ?? true), markup: own?.markup ?? model?.markup ?? null };
    },
    async write(app, patch) {
      if (patch.markup != null && !(patch.markup >= 1)) throw new Error("A markup can't be less than 1.");
      settings.set(app, { ...settings.get(app), ...patch });
      for (const [size, own] of settings) if (size !== app && modelOf(size) === app) settings.set(size, giveWay(own, patch));
    },
  };
}

export interface OperatorClientOptions {
  engine?: OperatorEngine;
  provider: PaymentProvider;
  env?: Record<string, string | undefined>;
  pricing: Pick<MarkupRule, "creditsPerUsd" | "default" | "keptBack">;
  /** Defaults to memory. */
  capabilities?: CapabilityStore;
  /** What the instance kept of the jobs it started. Only what an operator may be told is asked of it. */
  generations?: Pick<GenerationStore, "outcomeOf" | "tally" | "underWay"> | undefined;
  media?: Pick<MediaStore, "stored"> | undefined;
  /** Reads what the instance's own programs wrote. Left out, there is none to read. */
  serverLogs?: (() => Promise<ServerLog[]>) | undefined;
  /** Starts the instance's own programs again. Left out, none can be. */
  restarts?: ServerRestarts | undefined;
  /** Compares what the instance runs with what is newest. Left out, it doesn't know. */
  updates?: UpdateDesk | undefined;
  /** Where the instance keeps the API keys people make. Without it, and in mock-only mode, the mock's keys are listed. */
  apiKeys?: Pick<ApiKeys, "listAll" | "revokeAsOperator" | "createShared" | "listShared" | "revokeShared" | "changeShared" | "replaceShared" | "setRules"> | undefined;
  /** Where the instance keeps who shared keys' jobs were for. */
  customerJobs?: Pick<CustomerJobStore, "costs" | "customersOf"> | undefined;
  /** Where the instance keeps who started each of a workspace's jobs, and what each person may spend. */
  workspaceJobs?: WorkspaceJobStore | undefined;
  /** Where the instance keeps the addresses shared keys' apps are told at. */
  keyNotices?: KeyNotices | undefined;
  /** Where the instance keeps the engine keys it gives out. A shared key has one, as a person does. */
  builderKeys?: BuilderKeyStore | undefined;
  /** Where the instance keeps the links that let new people in. They are its own state, in mock-only mode too. */
  invitations?: Pick<PersonInvitations, "list" | "create" | "revoke"> | undefined;
  /** Who the instance sells to, asked each time since people join and leave. Shared keys needn't be named: they are never customers. */
  customers?: (() => Promise<Customers | null>) | undefined;
  /** Where whoever is asking is, so that today begins at their midnight. Defaults to where the server runs. */
  timeZone?: string | undefined;
}

/** How far back uncertain jobs are looked for: the most the engine lists. */
const UNCERTAIN_WINDOW = 500;
/** How many uncertain jobs are listed, each a read of its cost, and how many are read at once. */
const UNCERTAIN_LISTED = 40;
const COSTS_AT_ONCE = 8;
/** The most jobs whose costs are read in one go. */
export const JOB_COSTS_MAX = 100;
/** The most accounts whose costs are read in one go. */
export const ACCOUNT_COSTS_MAX = 100;

/** The jobs made from `start`, up to `end` and not at it, which is how the engine takes a window. */
export interface CostWindow {
  start: Date;
  end: Date;
}

function windowOf(over: number | CostWindow): CostWindow {
  if (typeof over !== "number") return over;
  const end = new Date();
  return { start: new Date(end.getTime() - over * 24 * 3600_000), end };
}
/** How long a lost generation is remembered: the instance forgets failures after this. */
const LOST_FOR_MS = 30 * 24 * 3600_000;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? null;
}

/** Who ran these jobs and how it went, the one that ran most first. */
function operatorsOf(list: ReadonlyArray<EngineJob>): ComputeOperator[] {
  const byOperator = new Map<string, { apps: Set<string>; runners: Set<string>; jobs: number; failures: number; times: number[] }>();
  for (const job of list) {
    for (const attempt of job.attempts) {
      if (!attempt.orchestrator_url) continue;
      const row = byOperator.get(attempt.orchestrator_url) ?? { apps: new Set(), runners: new Set(), jobs: 0, failures: 0, times: [] };
      row.apps.add(job.app);
      if (attempt.runner_url) row.runners.add(attempt.runner_url);
      row.jobs += 1;
      if (attempt.outcome !== "succeeded" && attempt.outcome !== "in_flight") row.failures += 1;
      if (attempt.timings?.response_ms) row.times.push(attempt.timings.response_ms);
      byOperator.set(attempt.orchestrator_url, row);
    }
  }
  const operators: ComputeOperator[] = [...byOperator].map(([url, row]) => ({
    orchestrator_url: url,
    runners: row.runners.size,
    apps: [...row.apps].sort(),
    jobs: row.jobs,
    failures: row.failures,
    median_response_ms: median(row.times),
    status: mockIsBlocked(url) ? "blocked" : "allowed",
  }));
  return operators.sort((a, b) => b.jobs - a.jobs);
}

/** How long something that went wrong is worth telling of. */
const TROUBLES_FOR_MS = 24 * 3600_000;

/** How far back the engine's jobs are read to say who ran them and how it went. */
const RECENT_JOBS = 200;

/** The days Overview's chart shows. */
const OVERVIEW_DAYS = 14;

export function createOperatorClient(options: OperatorClientOptions): OperatorClient {
  const { provider, pricing } = options;
  const zone = options.timeZone ?? hereZone();
  const capabilities = options.capabilities ?? memoryCapabilityStore();
  const engine = options.engine;
  const live = Boolean(engine) && !isMockOnly(options.env ?? process.env);
  const mock = <T>(data: T): Sourced<T> => ({ data, source: "mock" });
  // The sample provider's workspaces are samples. A live instance's are its own.
  const listed = <T>(data: T): Sourced<T> => ({ data, source: live ? "live" : "mock" });
  /** The instance's own keys. Null in mock-only mode, whatever it was given. */
  const peopleKeys = isMockOnly(options.env ?? process.env) ? null : (options.apiKeys ?? null);
  const customerJobs = isMockOnly(options.env ?? process.env) ? mockCustomerJobs() : options.customerJobs;
  const { budgets } = provider;
  /** The grant a budget can come out of: the first with room for it. */
  const grantWith = async (amount: Money): Promise<string | null> => (await budgets.listGrants()).find((grant) => Number(grant.funded.amount) - Number(grant.allocated.amount) >= Number(amount.amount))?.id ?? null;
  const tooMuch = { ok: false, problem: "grant_refused", detail: "No grant has that much left." } as const;
  const sharedKeysOn = (accounts: BuilderKeyStore, instanceKeys: NonNullable<typeof peopleKeys>, at: OperatorEngine): SharedKeys => {
    const access = (allowance: Money, grantId: string) => createBuilderAccess({ engine: at, budgets, store: accounts, newAccounts: { grantId, allowance }, label: "Shared key" });
    return createSharedKeys({
      keys: instanceKeys,
      budgets,
      access: {
        async open(id, budget) {
          const grantId = await grantWith(budget).catch(() => undefined);
          if (grantId === undefined) return { ok: false, problem: "unavailable", detail: "The funding couldn't be read." };
          return grantId === null ? tooMuch : access(budget, grantId).keyFor({ id });
        },
        forget: (id) => access({ amount: "0", currency: "USD" }, "").forget({ id }),
      },
    });
  };
  const sampleSharedKeys = (): SharedKeys =>
    createSharedKeys({
      keys: mockSharedKeys(),
      budgets,
      access: {
        async open(userId, amount) {
          const grantId = await grantWith(amount);
          if (grantId === null) return tooMuch;
          await budgets.provisionAllocation({ userId, grantId, amount });
          return { ok: true };
        },
        forget: async () => undefined,
      },
    });
  const sharedKeys = peopleKeys === null ? sampleSharedKeys() : live && engine && options.builderKeys && provider.id !== "mock" ? sharedKeysOn(options.builderKeys, peopleKeys, engine) : null;
  const keyNotices = peopleKeys === null ? mockKeyNotices() : options.keyNotices;
  const sharedKeysFrom: DataSource = peopleKeys === null ? "mock" : "live";
  const fromEngine = async <T>(call: (engine: OperatorEngine) => Promise<T>, fallback: () => T): Promise<Sourced<T>> => {
    if (live && engine) return { data: await call(engine), source: "live" };
    await latency(120, 260);
    return mock(fallback());
  };

  const costsBetween = (start: Date, end: Date) =>
    fromEngine((e) => read.costs(e, start.toISOString(), end.toISOString()), () => mockCostSummary(start.toISOString(), end.toISOString()));

  /** What was sold and what wasn't, in each of some windows that follow one another. */
  const salesIn = async (windows: ReadonlyArray<readonly [start: Date, end: Date]>) => {
    const [all, named] = await Promise.all([eachOf(windows, ([start, end]) => costsBetween(start, end)), options.customers?.() ?? null]);
    const source = all[0]?.source ?? "mock";
    if (!named) return { apart: all.map(({ data }) => ({ all: data, ...tellApart(data, { except: [] }, []) })), unread: 0, source, isCustomer: () => true };
    const sharedAccounts = [...((await sharedKeys?.list()) ?? []).map((key) => key.account_id), ...(live ? [CONSOLE_CHAT_ACCOUNT] : [])];
    const customers: Customers = "only" in named ? named : { except: [...new Set([...named.except, ...sharedAccounts])] };
    const ids = ("only" in customers ? customers.only : customers.except).slice(0, ACCOUNT_COSTS_MAX);
    /** Each account's costs in each window. A few at a time in all, since a month of a few accounts is over a hundred reads. */
    const costsOfAccounts = async (some: ReadonlyArray<string>, over: typeof windows): Promise<Array<Array<CostSummary | null>>> => {
      const asked = over.flatMap(([start, end]) => some.map((id) => [start.toISOString(), end.toISOString(), id] as const));
      const { data } = await fromEngine((e) => eachOf(asked, (one) => read.costs(e, ...one).catch(() => null)), () => asked.map((one): CostSummary | null => mockCostSummary(...one)));
      return over.map((_, index) => data.slice(index * some.length, (index + 1) * some.length));
    };
    const [whole = []] = await costsOfAccounts(ids, [[(windows[0] as (typeof windows)[number])[0], (windows.at(-1) as (typeof windows)[number])[1]]]);
    // Most accounts ran nothing, so only those that did are read for each window.
    const ran = ids.filter((_, index) => whole[index] && (whole[index].jobs_with_cost > 0 || whole[index].jobs_pending > 0));
    const each = windows.length === 1 ? [whole] : await costsOfAccounts(ran, windows);
    const isNamed = new Set(ids);
    return {
      apart: all.map(({ data }, index) => ({ all: data, ...tellApart(data, customers, (each[index] ?? []).filter((summary) => summary !== null)) })),
      unread: whole.filter((summary) => summary === null).length,
      source,
      isCustomer: (id: string) => isNamed.has(id) === "only" in customers,
    };
  };
  /** Revenue is delivered work's cost at the default markup. The network was paid for work nobody could confirm, as it was for work that failed. */
  const earned = ({ all, sold }: { all: CostSummary; sold: CostSummary }) => {
    const usd = (cls: keyof CostSummary["by_class"]) => Number(all.by_class[cls]?.fee_usd ?? 0);
    return { revenue_usd: Number(sold.by_class.delivered?.fee_usd ?? 0) * pricing.default, wholesale_usd: usd("delivered") + usd("failed_after_payment") + usd("uncertain") };
  };
  const jobs = (limit: number, before?: string) => fromEngine((e) => read.jobs(e, limit, before), () => (before ? mockJobs(ALL_SAMPLE_JOBS).filter((job) => Date.parse(job.created_at) < Date.parse(before)).slice(0, limit) : mockJobs(limit)));

  /** What a job took. One that can't be read is said to be unknown, and never holds up the rest. */
  const costOf = (e: OperatorEngine, id: string): Promise<EngineJobCost | null> => read.jobCost(e, id).catch(() => null);

  /** One read for each id, a few at a time, in the order asked. */
  const eachOf = async <I, T>(ids: ReadonlyArray<I>, readOne: (id: I) => Promise<T>): Promise<T[]> => {
    const found: T[] = [];
    for (let at = 0; at < ids.length; at += COSTS_AT_ONCE) found.push(...(await Promise.all(ids.slice(at, at + COSTS_AT_ONCE).map(readOne))));
    return found;
  };
  const costsOf = (e: OperatorEngine, ids: ReadonlyArray<string>) => eachOf(ids, (id) => costOf(e, id));

  // Only the team's own are limited from here. Nobody is charged a markup on the instance's own money.
  const TEAM_PRICING: MarkupRule = { creditsPerUsd: pricing.creditsPerUsd, default: 1, inDollars: true };
  const teamLimits = memberLimits(live ? (options.workspaceJobs ?? null) : null, provider, TEAM_PRICING, TEAM_PRICING.creditsPerUsd);
  const limitIn = (limit: MemberLimit | undefined): OperatorWorkspaceMember["limit"] => (limit ? { usd: limit.credits / TEAM_PRICING.creditsPerUsd, spent_usd: limit.spent / TEAM_PRICING.creditsPerUsd } : null);

  /** A workspace joined with its owner's name, plan and budget. */
  const describeWorkspace = async (workspace: Workspace): Promise<OperatorWorkspace & { plan_id: string | null }> => {
    const [owner, plan, allocation] = await Promise.all([
      provider.identity.getUser(workspace.owner_id).catch(() => null),
      provider.plans.getUserPlan(workspace.id).catch(() => null),
      provider.budgets.getAllocation(workspace.id).catch(() => null),
    ]);
    return {
      id: workspace.id,
      name: workspace.name,
      status: workspace.status,
      owner_id: workspace.owner_id,
      owner_name: owner?.name ?? (await provider.workspaces.listMembers(workspace.id)).find((member) => member.user_id === workspace.owner_id)?.name ?? workspace.owner_id,
      paid_by: workspace.paid_by ?? "customer",
      member_count: workspace.member_count,
      plan: plan?.name ?? null,
      plan_id: plan?.id ?? null,
      budget: allocation ? Number(allocation.granted.amount) : null,
      spent: allocation ? Number(allocation.spent.amount) : null,
      remaining: allocation ? Number(allocation.available.amount) : null,
      created_at: workspace.created_at,
    };
  };

  const client: OperatorClient = {
    provider,
    async listWorkspaces(search = "") {
      if (!provider.features.workspaces) return listed([]);
      await latency(120, 260);
      const needle = search.trim().toLowerCase();
      const matches = async ({ id, name }: Workspace): Promise<boolean> =>
        [id, name, ...(await provider.workspaces.listMembers(id)).flatMap((member) => [member.name, member.email])].some((value) => value?.toLowerCase().includes(needle));
      const all = (await provider.workspaces.list()).filter((workspace) => !isJustThem(workspace));
      const wanted = needle ? await Promise.all(all.map(matches)) : null;
      const rows = await Promise.all(all.filter((_, index) => wanted?.[index] ?? true).map(describeWorkspace));
      return listed(rows.map(({ plan_id: _planId, ...row }) => row).sort((a, b) => Number(b.paid_by === "instance") - Number(a.paid_by === "instance") || (a.paid_by === "instance" ? a.created_at.localeCompare(b.created_at) : 0) || a.name.localeCompare(b.name)));
    },
    async getWorkspace(id) {
      if (!provider.features.workspaces) return listed(null);
      await latency(120, 260);
      const workspace = await provider.workspaces.get(id);
      if (!workspace) return listed(null);
      const [row, members, invitations, limited, usage] = await Promise.all([
        describeWorkspace(workspace),
        provider.workspaces.listMembers(id),
        provider.workspaces.listInvitations(id),
        teamLimits.all(id),
        // The company pays what the network charges, with no markup to itself.
        provider.usage.getUsageByMember(id, workspace.paid_by === "instance" ? { ...USUAL_PRICING, default: 1 } : live ? pricing : undefined),
      ]);
      const belongs = new Set(members.map((member) => member.user_id));
      return listed({
        ...row,
        members: members.map((member) => {
          const used = usage.find((entry) => entry.member_id === member.user_id);
          return { ...member, credits: used?.credits ?? 0, jobs: used?.jobs ?? 0, last_used_at: used?.last_used_at ?? null, limit: limitIn(limited[member.user_id]) };
        }),
        invitations: invitations.map(({ token: _token, ...invitation }) => invitation),
        other_usage: usage
          .filter((entry) => entry.key_id !== null || !belongs.has(entry.member_id ?? ""))
          .map((entry) => ({ kind: entry.key_id ? ("key" as const) : ("former_member" as const), id: entry.key_id ?? entry.member_id ?? "", credits: entry.credits, jobs: entry.jobs, last_used_at: entry.last_used_at })),
      });
    },
    async setWorkspaceStatus(id, status) {
      await latency(200, 400);
      const { plan_id: _planId, ...row } = await describeWorkspace(await provider.workspaces.setStatus(id, status));
      return listed(row);
    },
    async createCompanyWorkspace(name, ownerId) {
      await latency(200, 400);
      return listed(await provider.workspaces.create({ name, ownerId, paidBy: "instance" }));
    },
    async addToWorkspace(id, person, role) {
      await latency(120, 260);
      return listed(await provider.workspaces.seat(id, person, role));
    },
    async setMemberLimit(id, userId, usd) {
      await latency(120, 260);
      if ((await provider.workspaces.get(id))?.paid_by !== "instance") throw new Error("A customer's workspace is its owner's to manage.");
      if ((await provider.workspaces.listMembers(id)).find((member) => member.user_id === userId)?.role === "owner") throw new Error("An owner has no limit.");
      await teamLimits.set(id, userId, memberLimit(usd === null ? null : Math.round(usd * TEAM_PRICING.creditsPerUsd)));
      return listed(limitIn((await teamLimits.all(id))[userId]));
    },
    async removeFromWorkspace(id, userId) {
      await latency(120, 260);
      if ((await provider.workspaces.get(id))?.paid_by !== "instance") throw new Error("A customer's workspace is its owner's to manage.");
      await provider.workspaces.removeMember(id, userId);
      return listed(true as const);
    },
    getEngineHealth: () => fromEngine(read.health, mockHealth),
    async listOfferings() {
      if (live && engine) return { data: await listOfferingsLive({ url: engine.url }), source: "live" };
      await latency();
      return mock(MOCK_OFFERINGS);
    },
    listJobs: (limit = 50, before) => jobs(limit, before),
    getJobDetail: (id) =>
      fromEngine(
        async (e) => {
          const [cost, outcome] = await Promise.all([costOf(e, id), options.generations?.outcomeOf(id) ?? null]);
          return { cost, outcome };
        },
        () => mockJobDetail(id),
      ),
    listJobCosts(ids) {
      const asked = ids.slice(0, JOB_COSTS_MAX);
      const byId = (costs: ReadonlyArray<EngineJobCost | null>) => Object.fromEntries(asked.map((id, index) => [id, costs[index] ?? null]));
      return fromEngine(async (e) => byId(await costsOf(e, asked)), () => byId(asked.map((id) => mockJobDetail(id).cost)));
    },
    listUncertainJobs: () =>
      fromEngine(
        async (e) => {
          const uncertain = (await read.jobs(e, UNCERTAIN_WINDOW)).filter((job) => job.state === "uncertain").slice(0, UNCERTAIN_LISTED);
          const costs = await costsOf(e, uncertain.map((job) => job.id));
          return uncertain.map((job, index): UncertainJob => ({ job, cost: costs[index] ?? null }));
        },
        () => mockJobs(UNCERTAIN_LISTED * 4).filter((job) => job.state === "uncertain").map((job) => ({ job, cost: mockJobDetail(job.id).cost })),
      ),
    async cancelJob(id) {
      if (live && engine) {
        try {
          return { data: { cancelled: true, job: await write.cancelJob(engine, id) }, source: "live" };
        } catch (cause) {
          if (!(cause instanceof EngineError) || cause.code !== "job_not_queued") throw cause;
          return { data: { cancelled: false, job: await read.job(engine, id).catch(() => null) }, source: "live" };
        }
      }
      await latency(200, 400);
      return mock(mockCancelJob(id));
    },
    async getGenerationTally() {
      if (live) {
        const [tally, stored] = await Promise.all([
          options.generations?.tally(new Date(Date.now() - LOST_FOR_MS)) ?? { to_collect: 0, collect_by: null, lost: 0 },
          options.media?.stored() ?? { files: 0, bytes: 0 },
        ]);
        return { data: { ...tally, stored_files: stored.files, stored_bytes: stored.bytes }, source: "live" };
      }
      await latency(100, 200);
      return mock(mockTally());
    },
    async getServerTroubles(programs) {
      const sample = isMockOnly(options.env ?? process.env);
      if (sample) await latency(120, 260);
      const logs = (sample ? mockServerLogs() : ((await options.serverLogs?.()) ?? [])).filter(({ program }) => !programs?.length || programs.includes(program));
      const kept = (state: ServerLog["state"]) => logs.filter((log) => log.state === state).map(({ program }) => program);
      return { data: { troubles: troublesIn(logs, Date.now() - TROUBLES_FOR_MS), read: kept("read"), silent: kept("silent") }, source: sample ? "mock" : "live" };
    },
    async countUnderWay() {
      if (!live || !engine) {
        await latency(80, 160);
        return mock({ all: 0, sessions: 0, runs: 0 });
      }
      const recent = Date.now() - JOB_LASTS_MS;
      try {
        const [jobs, sessions] = await Promise.all([read.jobs(engine, UNDER_WAY_OF), read.sessions(engine, UNDER_WAY_OF)]);
        // One the engine lost the end of stays "running" until it is restarted, so an old one that isn't a session doesn't count.
        const running = jobs.filter(({ state, created_at }) => state === "running" && Date.parse(created_at) > recent);
        const held = sessions.filter(({ state }) => state === "opening" || state === "open");
        const holding = running.filter(({ mode, created_at }) => mode === "session" && Date.parse(created_at) > Date.now() - SESSION_LASTS_MS);
        const different = (...lists: ReadonlyArray<ReadonlyArray<{ id: string }>>) => new Set(lists.flat().map(({ id }) => id)).size;
        return { data: { all: different(running, held), sessions: different(holding, held), runs: running.filter(({ mode }) => mode === "immediate").length }, source: "live" };
      } catch {
        const [all = 0, sessions = 0] = await Promise.all([options.generations?.underWay(new Date(recent)), options.generations?.underWay(new Date(Date.now() - SESSION_LASTS_MS), "sessions")]);
        return { data: { all, sessions, runs: 0 }, source: "live" };
      }
    },
    async listRestartable() {
      const sample = isMockOnly(options.env ?? process.env);
      return { data: sample ? ["engine", "discovery"] : (options.restarts?.programs() ?? []), source: sample ? "mock" : "live" };
    },
    async restartProgram(program) {
      if (isMockOnly(options.env ?? process.env)) {
        await latency(900, 1400);
        return mock("restarted");
      }
      if (!options.restarts?.restart) throw new Error("This client can't restart anything.");
      return { data: await options.restarts.restart(program), source: "live" };
    },
    async getUpdates() {
      const sample = isMockOnly(options.env ?? process.env);
      if (sample) await latency(200, 400);
      return { data: (await options.updates?.read()) ?? { by: "host", state: "unknown", parts: [], follows: false }, source: sample ? "mock" : "live" };
    },
    async installUpdate(version, { wait } = { wait: true }) {
      if (!options.updates?.install) throw new Error("This client can't install an update.");
      return { data: await options.updates.install(version, wait), source: isMockOnly(options.env ?? process.env) ? "mock" : "live" };
    },
    async countUpdateStops() {
      return { data: (await options.updates?.making?.()) ?? 0, source: isMockOnly(options.env ?? process.env) ? "mock" : "live" };
    },
    async cancelUpdate() {
      if (!options.updates?.cancel) throw new Error("This client can't cancel an update.");
      return { data: await options.updates.cancel(), source: isMockOnly(options.env ?? process.env) ? "mock" : "live" };
    },
    listActors: () => fromEngine(read.actors, mockActors),
    async setActorStatus(actorId, status) {
      if (live && engine) {
        await write.setAllocationStatus(engine, actorId, status);
        return { data: true, source: "live" };
      }
      await latency(200, 400);
      if (provider.features.users) await provider.identity.setUserStatus(actorId, status);
      setMockActorStatus(actorId, status);
      return mock(true);
    },
    listAccessKeys: () => fromEngine(read.keys, mockKeys),
    async issueAccessKey(input) {
      if (live && engine) {
        const issued = await write.issueKey(engine, input);
        return { data: { key: issued.key, token: issued.token }, source: "live" };
      }
      await latency(250, 450);
      return mock(mockIssueKey(input));
    },
    async revokeAccessKey(keyId) {
      if (live && engine) {
        await write.revokeKey(engine, keyId);
        return { data: await read.key(engine, keyId), source: "live" };
      }
      await latency(200, 400);
      return mock(mockRevokeKey(keyId));
    },
    async listPeopleApiKeys(workspaceId) {
      if (peopleKeys) return { data: (await peopleKeys.listAll()).filter((key) => (workspaceId === undefined ? key.workspace_id !== key.user_id : (key.workspace_id ?? key.user_id) === workspaceId)), source: "live" };
      await latency(100, 200);
      return mock(await listPeopleStoredKeys(workspaceId));
    },
    async revokePersonApiKey(id) {
      if (peopleKeys) return { data: await peopleKeys.revokeAsOperator(id), source: "live" };
      await latency(200, 350);
      return mock(await revokePersonStoredKey(id));
    },
    async setKeyRules(rules) {
      if (peopleKeys) return { data: await peopleKeys.setRules(rules), source: "live" };
      await latency(200, 350);
      return mock(await setStoredKeyRules(rules));
    },
    async listSharedApiKeys() {
      return { data: (await sharedKeys?.list()) ?? null, source: sharedKeysFrom };
    },
    async createSharedApiKey(input) {
      if (!sharedKeys) throw new ApiKeyRefused("account", "This instance can't give a key a budget of its own.");
      return { data: await sharedKeys.create(input), source: sharedKeysFrom };
    },
    async changeSharedApiKey(id, change) {
      return { data: (await sharedKeys?.change(id, change)) ?? null, source: sharedKeysFrom };
    },
    async replaceSharedApiKey(id, keepOld) {
      return { data: (await sharedKeys?.replace(id, keepOld)) ?? null, source: sharedKeysFrom };
    },
    async revokeSharedApiKey(id) {
      const revoked = (await sharedKeys?.revoke(id)) ?? null;
      if (revoked) await keyNotices?.remove(id);
      return { data: revoked, source: sharedKeysFrom };
    },
    async listKeyNotices() {
      return { data: (await keyNotices?.states()) ?? {}, source: sharedKeysFrom };
    },
    async setKeyNotices(id, url) {
      const key = (await sharedKeys?.list())?.find((entry) => entry.id === id && entry.status === "active");
      return { data: key && keyNotices ? await keyNotices.set(key, url) : null, source: sharedKeysFrom };
    },
    async removeKeyNotices(id) {
      await keyNotices?.remove(id);
      return { data: true, source: sharedKeysFrom };
    },
    async testKeyNotices(id) {
      return { data: (await keyNotices?.test(id)) ?? { sent: false, problem: "there is no address" }, source: sharedKeysFrom };
    },
    async listPersonInvitations() {
      return { data: (await options.invitations?.list()) ?? [], source: "live" };
    },
    async createPersonInvitation(input) {
      if (!options.invitations) throw new Error("This instance keeps no invitations.");
      return { data: await options.invitations.create(input), source: "live" };
    },
    async revokePersonInvitation(id) {
      return { data: (await options.invitations?.revoke(id)) ?? false, source: "live" };
    },
    getCostSummary(over) {
      const { start, end } = windowOf(over);
      if (typeof over === "number") return costsBetween(start, end);
      return fromEngine((e) => read.costs(e, start.toISOString(), end.toISOString()), () => mockCostsSince(start.toISOString(), end.toISOString()));
    },
    getAccountCosts(ids, over) {
      const asked = ids.slice(0, ACCOUNT_COSTS_MAX);
      const { start, end } = windowOf(over);
      const window = [start.toISOString(), end.toISOString()] as const;
      return fromEngine(
        async (e) => {
          const found = await eachOf(asked, (id) => read.costs(e, ...window, id).catch(() => null));
          return Object.fromEntries(asked.map((id, index) => [id, found[index] ?? null]));
        },
        () => Object.fromEntries(asked.map((id) => [id, (typeof over === "number" ? mockCostSummary : mockCostsSince)(...window, id)])),
      );
    },
    async getCustomerCosts(between) {
      return { data: (await customerJobs?.costs(between)) ?? { customers: [], since: null }, source: sharedKeysFrom };
    },
    async listJobCustomers(jobIds) {
      return { data: (await customerJobs?.customersOf(jobIds)) ?? {}, source: sharedKeysFrom };
    },
    listRunners: (app) => fromEngine((e) => read.runners(e, app), () => mockRunners(app)),

    async getSales(days) {
      const end = new Date();
      const { apart, unread, source } = await salesIn([[new Date(end.getTime() - days * 24 * 3600_000), end]]);
      return { data: { ...(apart[0] as (typeof apart)[number]), unread }, source };
    },

    async getOverview(days = OVERVIEW_DAYS) {
      const now = new Date();
      // Midnight to midnight, the last one ending now. The engine's window takes its
      // start and leaves out its end, and goes by when a job was made, so every job is in exactly one day.
      const starts = lastDays(zone, days, now);
      // The engine has no figures per day, so each day is asked for.
      // What the instance ran for itself is paid for like anything else, and earns nothing.
      const [list, { apart, isCustomer }] = await Promise.all([jobs(200), salesIn(starts.map((start, index) => [start, starts[index + 1] ?? now]))]);
      // Retail revenue isn't known to the engine: it comes from the provider's usage. Until a provider
      // reports it, revenue is delivered work's cost at the instance's default markup.
      const totals = apart.map((part) => ({ ...earned(part), pending_usd: Number(part.all.by_class.pending?.fee_usd ?? 0) }));
      const dayStart = starts.at(-1) as Date;
      const latest = totals.at(-1) as (typeof totals)[number];
      const today = list.data.filter((job) => Date.parse(job.created_at) >= dayStart.getTime());
      const week = now.getTime() - 7 * 24 * 3600_000;
      const stats: OverviewStats = {
        active_users: new Set(list.data.filter((job) => Date.parse(job.created_at) >= week && isCustomer(job.actor_id)).map((job) => job.actor_id)).size,
        jobs_today: today.length,
        jobs_failed_today: today.filter((job) => (job.state === "failed" && !wasCancelled(job)) || job.state === "uncertain").length,
        revenue_usd: latest.revenue_usd,
        wholesale_usd: latest.wholesale_usd,
        margin_usd: latest.revenue_usd - latest.wholesale_usd,
        pending_usd: latest.pending_usd,
        // Until the payment provider reports what users were charged.
        revenue_estimated: true,
        series: totals.map(({ revenue_usd, wholesale_usd }, index) => ({ day: dateIn(zone, starts[index] as Date), revenue_usd, wholesale_usd })),
      };
      return { data: stats, source: "mock" };
    },

    async getMoneySeries(range) {
      const now = new Date();
      const starts = stepsOf(range, zone, now);
      const begun = starts.filter((start) => start < now);
      const { apart: [earlier, ...apart] } = await salesIn([[rangeBefore(range, zone, starts[0] as Date), rangeBefore(range, zone, now)], ...begun.map((start, index) => [start, begun[index + 1] ?? now] as const)]);
      const before = earlier ? earned(earlier) : null;
      return {
        data: {
          range,
          time_zone: zone,
          revenue_estimated: true,
          steps: starts.map((start, index) => ({ at: start.toISOString(), ...(apart[index] ? earned(apart[index]) : { revenue_usd: 0, wholesale_usd: 0 }), later: start >= now })),
          before: before && before.wholesale_usd > 0 ? before : null,
        },
        source: "mock",
      };
    },

    async listComputeOperators() {
      const list = await jobs(RECENT_JOBS);
      return { data: operatorsOf(list.data), source: list.source };
    },
    async getModelRecord(app) {
      const list = await jobs(RECENT_JOBS);
      const ended = list.data.filter((job) => listedApp(job.app) === app && job.completed_at !== null && !wasCancelled(job));
      const succeeded = ended.filter((job) => job.state === "succeeded");
      const record: ModelRecord = {
        looked_through: list.data.length,
        jobs: ended.length,
        succeeded: succeeded.length,
        median_run_ms: median(succeeded.flatMap((job) => ranMs(job) ?? [])),
        operators: operatorsOf(ended),
      };
      return { data: record, source: list.source };
    },
    async setComputeOperatorBlocked(orchestratorUrl, blocked) {
      await latency(200, 400);
      mockSetBlocked(orchestratorUrl, blocked);
      return mock(true);
    },

    async listPayments() {
      await latency(160, 320);
      return mock(mockPayments());
    },
    async refundPayment(id) {
      await latency(400, 700);
      return mock(mockRefund(id));
    },
    async getBillingSettings() {
      await latency(100, 200);
      return mock(mockBilling());
    },
    async updateBillingSettings(patch) {
      await latency(200, 400);
      return mock(mockUpdateBilling(patch));
    },
    async getCapabilitySetting(app) {
      return { data: { app, ...capabilities.read(app) }, source: "live" };
    },
    async updateCapabilitySetting(app, patch) {
      if (patch.markup != null && options.pricing.keptBack) throw new Error("Every model has the same markup here, since it is kept when credits are bought. Change it in the config, under pricing.");
      await capabilities.write(app, patch);
      return { data: { app, ...capabilities.read(app) }, source: "live" };
    },
    async resetCapabilitySettings() {
      await capabilities.reset();
      return { data: true, source: "live" };
    },
  };
  return client;
}
