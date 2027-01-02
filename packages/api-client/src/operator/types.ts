import type { EngineMoney, GenerationFailureCode, GenerationState } from "../types";
/** Operator-side types. The engine shapes are as documented in docs/research/engine.md §4. */

import type { Workspace, WorkspaceInvitation, WorkspaceMember } from "../provider/types";

export type JobState = "queued" | "running" | "succeeded" | "failed" | "uncertain";
export type CostClass = "delivered" | "failed_after_payment" | "uncertain" | "pending";

export interface Fees {
  fee_eth: string;
  fee_usd: string | null;
  row_count: number;
}

export interface JobAttempt {
  job_id: string;
  number: number;
  runner_url: string | null;
  orchestrator_url: string | null;
  allocation_id: string | null;
  payment_sent: boolean;
  outcome: string;
  status_code: number | null;
  started_at: string;
  ended_at: string | null;
  timings: { challenge_ms: number | null; signing_ms: number | null; response_ms: number | null } | null;
}

export interface JobFailure {
  kind: string;
  message: string;
  status_code: number | null;
  body: string | null;
  payment_sent: boolean;
  reason: string | null;
}

/**
 * Where the engine has an async job's answer. Only what says whether it is still held is read: what the answer
 * was, how large and where it is served are its owner's.
 */
export interface JobResultHold {
  storage: "inline" | "stored";
  /** When the engine drops it. Null for an answer that was never stored, or one kept as long as its job. */
  expires_at: string | null;
}

/** `GET /v1/jobs` item. */
export interface EngineJob {
  id: string;
  actor_id: string;
  tenant_id: string;
  operation_ref: string | null;
  /** `session`: a paid hold on a runner that was asked through the engine while it was open. */
  mode: "immediate" | "async" | "session";
  app: string;
  capability: string | null;
  model: string | null;
  state: JobState;
  /** What the failure is about, where the job has failed. Null for one that has not. */
  category: "validation" | "access" | "capacity" | "execution" | "payment" | "reporting" | null;
  /** What is safe next, where the engine has one. `resume` for a queued job; null for one running or succeeded. */
  recovery: "retry" | "resume" | "check" | "fix_request" | "admin" | "final" | null;
  attempts: JobAttempt[];
  failure: JobFailure | null;
  result: JobResultHold | null;
  created_at: string;
  /** When a worker took an async job. Null while it waits, and for an immediate job, which starts when it is created. */
  started_at: string | null;
  completed_at: string | null;
}

/** `GET /v1/jobs/{id}/cost`. `fees` is final once the status is `observed` or `corrected`, and `none` cost nothing. */
export interface EngineJobCost {
  status: "none" | "pending" | "observed" | "corrected";
  fees: Fees;
  /** The part that delivered something. */
  billable: Fees;
  attempts: Array<{ attempt_number: number; cost_class: CostClass; fees: Fees }>;
}

/**
 * What the instance's own record says became of a job: times and a state, and nothing of what was asked for or
 * made. An operator never sees either (docs/generation.md, G12).
 */
export interface JobOutcome {
  job_id: string;
  state: GenerationState;
  failure_code: GenerationFailureCode | null;
  ended_at: string | null;
  /** When what it cost is next looked at to be given back. Null: nothing is due. */
  settle_at: string | null;
  given_back_at: string | null;
}

/** What a job's row opens to, beside the job itself. */
export interface OperatorJobDetail {
  /** Null when the engine couldn't say what the job cost. */
  cost: EngineJobCost | null;
  /** Null for a job this instance didn't start, or has since forgotten. */
  outcome: JobOutcome | null;
}

/** A job nobody can say the end of, with what it took. The operator decides what to do about it (G7). */
export interface UncertainJob {
  job: EngineJob;
  /** Null when the engine couldn't say. */
  cost: EngineJobCost | null;
}

/** Cancelling a waiting job: the job as it now is, and whether it was this that ended it. */
export interface JobCancellation {
  cancelled: boolean;
  /** A runner had already taken it, or it had ended. Null when the engine didn't hand the job back. */
  job: EngineJob | null;
}

/** Where the instance's own part of generation stands, in counts. */
export interface GenerationTally {
  /** Finished at the engine and not yet copied into a library. */
  to_collect: number;
  /** When the engine drops the first of those. Null with none. */
  collect_by: string | null;
  /** Finished and never copied out, of those the instance still remembers: 30 days. */
  lost: number;
  /** Files in every library, and their size. */
  stored_files: number;
  stored_bytes: number;
}

/** `GET /v1/clearinghouse/actors` item: the tenant's allotted actors and the people an identity provider signed in. */
export interface KnownActor {
  tenant_id: string;
  actor_id: string;
  label: string;
  name: string | null;
  allocation: {
    grant_id: string;
    allocation_id: string;
    currency: string;
    status: "active" | "paused" | "exhausted" | "revoked";
    created_at: string;
    updated_at: string;
    label: string;
  } | null;
  first_seen_at: string | null;
  last_seen_at: string | null;
  /** Whether the actor has been given an allocation. */
  allotted: boolean;
}

/**
 * `GET /v1/keys` item. A tenant admin is an admin of its own tenant; a clearinghouse admin is an admin of
 * every tenant and the only kind that can enlarge a grant.
 */
export interface AccessKey {
  key_id: string;
  kind: "actor" | "tenant_admin" | "clearinghouse_admin" | "auditor" | "service";
  actor_id: string;
  tenant_id: string;
  permissions: string[];
  label: string;
  created_at: string;
  revoked_at: string | null;
}

/**
 * The kinds of key an instance can issue with its own admin token: a builder's, and a read-only one. Another
 * admin key for the tenant is a clearinghouse admin's to issue, on the host.
 */
export type IssuableKeyKind = "actor" | "auditor";

/** `GET /v1/costs/summary`. */
export interface CostSummary {
  start: string;
  end: string;
  by_class: Record<CostClass, Fees>;
  jobs_with_cost: number;
  jobs_pending: number;
  by_app: Record<string, Partial<Record<CostClass, Fees>>>;
}

/** `GET /readyz`. */
export interface EngineHealth {
  ready: boolean;
  discovery_fresh: boolean;
  discovery_observed_at: string | null;
  discovery_error: string | null;
  cost_sync_at: string | null;
  cost_sync_error: string | null;
  running_jobs: number;
  /** Async jobs waiting for a runner, and how long the oldest has waited. */
  queued_jobs: number;
  oldest_queued_s: number | null;
  /** Cost rows the last sync could not place. */
  cost_sync_set_aside: number | null;
  /** Ended jobs whose cost stayed pending past the engine's patience, and how long ago the oldest ended. */
  costs_pending_too_long: number | null;
  oldest_pending_cost_s: number | null;
  /** Payments signed since this process started that named no payment session, so their cost is uncertain. */
  payments_without_id: number;
  /** Which half of the engine this deployment serves: `both`, `work` or `clearinghouse`. */
  role: string;
  version: string;
}

/** `GET /v1/clearinghouse/grant`: the tenant's one grant, as the payment provider reports it. */
export interface TenantGrant {
  tenant_id: string;
  name: string;
  status: string;
  total: EngineMoney;
  unallocated: EngineMoney;
  spent: EngineMoney;
  allocated_unspent: EngineMoney;
}

/** `GET /v1/runners?app=` item. */
export interface Runner {
  url: string;
  app: string;
  mode: string | null;
  orchestrator_url: string | null;
  capacity: number | null;
  capacity_available: number | null;
  capacity_used: number | null;
  /** What the runner advertises, as discovery read it. Any of its parts can be missing. */
  price_info: { price: string | null; price_usd: string | null; unit: string | null; currency: string | null } | null;
  observed_at: string | null;
  version: string | null;
  gpu: { id: string | null; name: string | null; vram_mb: number | null } | null;
  /** Where a client reads the app's OpenAPI document. The runner's own claim; the engine never fetches it. */
  openapi_url: string | null;
  /** The runner's own description, as JSON in a string. Its shape varies by runner; read it with `runnerModel`. */
  metadata: string | null;
}

/** An operator's view of one compute operator, derived from the jobs it served. */
export interface ComputeOperator {
  orchestrator_url: string;
  runners: number;
  apps: string[];
  jobs: number;
  failures: number;
  median_response_ms: number | null;
  status: "allowed" | "blocked";
}

/** How one model has done for this instance, derived from its recent jobs. */
export interface ModelRecord {
  /** How many of the instance's latest jobs were looked through, whichever model they ran. */
  looked_through: number;
  /** Those that ran this model and have ended. One cancelled while it waited isn't counted. */
  jobs: number;
  succeeded: number;
  /** Half of those that succeeded were done within this. Null when none say how long they ran. */
  median_run_ms: number | null;
  /** Who ran them, the one that ran most first. */
  operators: ComputeOperator[];
}

export interface Payment {
  id: string;
  user_id: string;
  user_name: string;
  description: string;
  amount: { amount: string; currency: string };
  status: "paid" | "failed" | "refunded";
  created_at: string;
  invoice_id: string | null;
}

export interface BillingSettings {
  processor: { connected: boolean; name: string | null };
  currency: string;
  collect_tax: boolean;
  tax_region: string | null;
}

/** What the instance does with one discovered capability. */
export interface CapabilitySetting {
  app: string;
  enabled: boolean;
  /** Multiplier on wholesale cost; null uses the instance default. */
  markup: number | null;
}

/** A capability on the network as the operator sees it: what it's called, whether this instance offers it, and who can run it now. */
export interface OfferedCapability {
  app: string;
  /** What it is, as the interface names it: "Text to video". */
  name: string;
  /** Whether this instance offers it to its users. */
  enabled: boolean;
  /** Multiplier on wholesale cost; null uses the instance default. */
  markup: number | null;
  /** Compute operators' runners that advertise it, and how many are ready now. */
  runner_count: number;
  ready_count: number;
  /** True when discovery hasn't seen it lately. */
  stale: boolean;
}

export interface OverviewStats {
  active_users: number;
  jobs_today: number;
  jobs_failed_today: number;
  /** Credits charged, as money at the instance's rate. */
  revenue_usd: number;
  wholesale_usd: number;
  margin_usd: number;
  pending_usd: number;
  /** True while revenue is worked out from wholesale cost at the default markup, rather than reported by the payment provider. */
  revenue_estimated: boolean;
  /** Per day, oldest first. */
  series: Array<{ day: string; revenue_usd: number; wholesale_usd: number }>;
}

/** How far back the money is looked at: today by the hour, the last 7 or 30 days by the day, or the last 12 months. */
export type MoneyRange = "today" | "week" | "month" | "year";

/** What was earned and paid over a range, a step at a time, oldest first. Hours still to come are there, with nothing in them. */
export interface MoneySeries {
  range: MoneyRange;
  /** Where the hours and days are counted, and so what they are called. */
  time_zone: string;
  /** True while revenue is worked out from cost at the default markup, rather than reported by the payment provider. */
  revenue_estimated: boolean;
  steps: Array<{ at: string; revenue_usd: number; wholesale_usd: number; /** Whether it hasn't begun. */ later: boolean }>;
  /** The same length of time just before, up to the same moment in it. Null where nothing was paid for then. */
  before: { revenue_usd: number; wholesale_usd: number } | null;
}

/** A workspace as the operator sees it: the provider's shared account joined with its budget and plan. */
export interface OperatorWorkspace {
  id: string;
  name: string;
  status: "active" | "paused";
  owner_id: string;
  owner_name: string;
  /** The instance pays for its own company's workspace, and customers for theirs. */
  paid_by: NonNullable<Workspace["paid_by"]>;
  member_count: number;
  plan: string | null;
  /** The workspace's allocation, in the provider's currency; null when it has none. */
  budget: number | null;
  spent: number | null;
  remaining: number | null;
  created_at: string;
}

export interface OperatorWorkspaceMember extends WorkspaceMember {
  credits: number;
  jobs: number;
  last_used_at: string | null;
  /** The most they may spend in a calendar month, and what they have spent of it, in dollars. Null: no limit. */
  limit: { usd: number; spent_usd: number } | null;
}

/** One workspace with who belongs, who is invited and what each has used. */
export interface OperatorWorkspaceDetail extends OperatorWorkspace {
  plan_id: string | null;
  members: OperatorWorkspaceMember[];
  /** Waiting invitations, without the link that answers them: that is the invited person's. */
  invitations: Array<Omit<WorkspaceInvitation, "token">>;
  /** What the workspace's API keys and people who have left used. */
  other_usage: Array<{ kind: "key" | "former_member"; id: string; credits: number; jobs: number; last_used_at: string | null }>;
}

/**
 * How far setting up payments has got, from the amount an owner chose and what the wallet that pays for jobs has. There is
 * no key in it: the wallet's address is public.
 */
export interface ClearinghouseSetup {
  /** ETH still to be sent, ETH being set aside, or jobs can be paid for. */
  step: "eth" | "starting" | "ready";
  /** What the instance may spend to start with, in US dollars. */
  limit_usd: number;
  address: string;
  /** What is still to be sent, in ETH to four places. Null when nothing is, or while the wallet can't be read. */
  send_eth: string | null;
  send_usd: number | null;
  /** The part of it that is held in reserve rather than spent. */
  reserve_usd: number | null;
  /** What has arrived so far, when it wasn't enough. */
  arrived_eth: string | null;
  /** What to buy for that, in US dollars. Null where no ETH is sold, or not as much, and while the amount isn't known. */
  buy_usd: number | null;
}

/** ETH its owner has asked for back, in the console or with `livepeer clearinghouse withdraw`. */
export interface ClearinghouseTakingBack {
  /**
   * `asked` until the network has been told, `waiting` while it holds the ETH, `back` once nothing is set aside, and `starting`
   * from when someone starts payments again until jobs can run.
   */
  step: "asked" | "waiting" | "back" | "starting";
  /** How much it is, in ETH to four places. Null when nobody asked for it here and nothing is set aside, or it can't be read. */
  eth: string | null;
  /** When the network lets go of it, at the latest. */
  ready_at: string | null;
}

/** What the wallet that pays for this instance's jobs has, as Funding tells it. */
export interface PayingWallet {
  /** Set aside for jobs, in dollars. Nothing once it is asked for back. */
  usd: number;
  /** The same in ETH, to four places. */
  eth: string;
  /** ETH the network wants kept beside it, to four places. */
  reserve_eth: string;
  reserve_usd: number;
  /** The most expensive job it can pay for right now, in dollars. */
  largest_usd: number;
}

/** ETH someone chose to add, and where it has got to. */
export interface EthTopUp {
  /** What was chosen, in US dollars, and what that was in ETH then. */
  usd: number;
  send_eth: string;
  /** How much of that goes into the reserve, which is short, before any is for jobs. Null when none does. */
  reserve_eth: string | null;
  /** Null on sample data, which has no wallet: someone could send real ETH to an invented address. */
  address: string | null;
  /** Not here yet, in the wallet but not set aside, there to be spent, or all of it in the reserve, which was short. */
  step: "waiting" | "arriving" | "done" | "reserve";
  /** What to buy for that, in US dollars. Null where no ETH is sold, or not as much. */
  buy_usd: number | null;
}

/** What a clearinghouse's wallet has set aside on the network to pay for jobs. */
export interface ClearinghouseFunds {
  deposit: { eth: string; usd: number };
  /** Paid from only once the deposit runs out. */
  reserve: { eth: string; usd: number };
}

/** One of the instance's own programs whose log the console can read. Payments and the wallet are not among them. */
export type ServerProgram = "console" | "engine" | "discovery";

/** One that can be started again from the console. The console itself can't: it would go down with the request. */
export type RestartableProgram = Exclude<ServerProgram, "console">;

/** What the console can start again, and how. Only a client that may change things is given `restart`. */
export interface ServerRestarts {
  /** The programs with a helper beside them. */
  programs: () => ReadonlyArray<RestartableProgram>;
  /** Answers once the program is running again. */
  restart?: (program: RestartableProgram) => Promise<RestartOutcome>;
}

/** `too_soon`: it was restarted within the last few minutes. `silent`: its helper didn't answer. */
export type RestartOutcome = "restarted" | "too_soon" | "silent";

/** A part of the instance beside the console and Studio, each with a version of its own. */
export type InstancePart = "engine" | "discovery" | "payments" | "wallet" | "identity";

/** Whether a newer version is ready, and where it is started (`docs/updates.md`). */
export interface InstanceUpdates {
  /** `github`: a run on GitHub that a person approves. `helper`: from here, by the helper on the server. `command`: one command on the server. `host`: somewhere this instance doesn't know of. */
  by: "github" | "helper" | "command" | "host";
  /** `unknown`: this instance doesn't know what it runs. `unreachable`: GitHub didn't answer. */
  state: "ready" | "current" | "unknown" | "unreachable";
  /** The parts with a newer version, where each has its own. */
  parts: ReadonlyArray<InstancePart>;
  /** Whether the console and Studio move by themselves. */
  follows: boolean;
  href?: string;
  command?: string;
  /** The version that runs, where releases are numbered, and the newer one. */
  version?: string;
  next?: string;
  /** What is new in it. */
  notes?: string;
  /** The last update asked for here, until it is old news. */
  install?: UpdateProgress | null;
}

/** What is being made at one moment, everyone's. */
export interface UnderWay {
  all: number;
  /** Those that hold a session with a GPU operator, as every video does. A restart of the engine ends them, for ten minutes and more of work. */
  sessions: number;
  /** Those someone is waiting for an answer from, such as Chat's. */
  runs: number;
}

/**
 * How far an update has got. `building` and `waiting` change nothing that runs, so they can be cancelled. `went_back`: the
 * new version didn't stay up, and the old one is back with everything it had. `failed`: it was never installed.
 */
export interface UpdateProgress {
  version: string;
  state: "asked" | "building" | "waiting" | "installing" | "done" | "went_back" | "failed" | "cancelled";
  /** How many things are being made that it waits for. */
  making: number;
  /** The engine keeps running, so videos being made carry on and aren't waited for. Known once it is built. */
  videos_carry_on: boolean;
  why: string | null;
  at: string;
}

/** Where the instance's updates are read and asked for. Only a client that may change things is given `install` and `cancel`. */
export interface UpdateDesk {
  read: () => Promise<InstanceUpdates>;
  /** `wait`: for what is being made. Without it that is lost. */
  install?: (version: string, wait: boolean) => Promise<UpdateProgress>;
  /** How many videos and pictures are being made, which an update that doesn't wait would lose. */
  making?: () => Promise<number>;
  /** Null when it is too late to. */
  cancel?: () => Promise<UpdateProgress | null>;
}

/** The end of what a program wrote, oldest first (`docs/server-logs.md`). */
export interface ServerLog {
  /** The GPU operators its program asks, in its own order, as addresses. Its lines name them by their place in it. */
  operators?: string[];
  program: ServerProgram;
  /** `off`: nothing here keeps it. `silent`: something should, and didn't answer. */
  state: "read" | "off" | "silent";
  started_at: string | null;
  /** `error` is where it was written, where that is known: a program writes what went wrong apart from the rest. */
  lines: Array<{ at: string; text: string; error?: boolean }>;
}
