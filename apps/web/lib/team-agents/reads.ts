import type { AgentFinding, AgentJobClaim, ComputeOperator, CostSummary, EngineHealth, EngineJob, Grant, OfferedCapability, OperatorAuditEntry, OperatorStatus, OverviewStats } from "@livepeer/api-client";

import { onItsOwn } from "@livepeer/api-client/proposals";

import { FAILED, recorded } from "../operator-devices/recording";
import { ApiError, type Context, type Operation } from "../public-api/operations";

/** Something an agent on the team may read: what it is given of the answer, and what its request is held to. */
interface Read {
  held?: Record<string, unknown>;
  /** Picks what an agent sees, field by field, so one added to the answer later isn't shown to it by accident. */
  show: (answer: unknown) => unknown;
}

const read = <T>(show: (answer: T) => unknown, held?: Record<string, unknown>): Read => ({ show: show as Read["show"], ...(held ? { held } : {}) });

/** The longest of a failure's words an agent is given. */
const MESSAGE_MAX = 300;

/**
 * A job without its answer, its caller's own reference and the runner's own words (`failure.body`), which can
 * repeat what someone asked for. Its person is the account's id.
 */
const job = ({ id, actor_id, mode, app, capability, model, state, category, recovery, attempts, failure, created_at, started_at, completed_at }: EngineJob) => ({
  id, actor_id, mode, app, capability, model, state, category, recovery, created_at, started_at, completed_at,
  attempts: attempts.map(({ number, runner_url, orchestrator_url, payment_sent, outcome, status_code, started_at, ended_at, timings }) => ({ number, runner_url, orchestrator_url, payment_sent, outcome, status_code, started_at, ended_at, timings })),
  failure: failure && { kind: failure.kind, message: failure.message.slice(0, MESSAGE_MAX), status_code: failure.status_code, payment_sent: failure.payment_sent, reason: failure.reason?.slice(0, MESSAGE_MAX) ?? null },
});

/** A finding without who closed it by name, or the name of whoever its change is about. What a person asked for says neither who they are nor how they put it. */
const finding = ({ id, agent, by, title, detail, created_at, closed_at, proposal }: AgentFinding) => ({
  id, agent: by === "person" ? "Someone on the team" : agent, by, title, detail: by === "person" ? "" : detail, created_at, closed_at,
  proposal: proposal && { change: proposal.change, target: proposal.target, amount: proposal.amount, decision: proposal.decision },
});

const claim = ({ job_id, agent, claimed_at, until }: AgentJobClaim) => ({ job_id, agent, claimed_at, until });

/** The changes whose target and words are about models, GPU operators, jobs and settings. Others can hold a person's name or address. */
const ABOUT_THE_SERVICE: ReadonlySet<string> = new Set([
  "updateCapability", "resetCapabilities", "operator_set_capability", "operator_set_capability_enabled", "operator_reset_capabilities", "operator_cancel_job",
  "setOperatorBlocked", "retryJob", "cancelJob", "saveInstanceSettings", "resetInstanceSettings",
]);

/** A change without who made it by name, and with what it says only where that can't be about a person. */
const changed = ({ id, at, user_id, operation, target, detail }: OperatorAuditEntry) => {
  const plain = operation !== null && ABOUT_THE_SERVICE.has(operation);
  return { id, at, user_id, operation, target: plain ? target : null, detail: plain ? detail : null, failed: detail?.startsWith("failed: ") ?? false };
};

/**
 * Everything an agent on the team may read. With `TEAM_AGENT_POSTS` it is all it may call: an operation that isn't here is refused,
 * so a new one is closed to agents until someone decides otherwise (`docs/team-agents.md`). One an owner let cancel stuck jobs also has `TEAM_AGENT_CHANGES`. None of these changes
 * anything, and none shows a person's name or email, what they asked for, or a report.
 */
export const TEAM_AGENT_READS: Readonly<Record<string, Read>> = {
  operator_status: read(({ checked_at, attention, today, service }: OperatorStatus) => ({ checked_at, attention: attention.filter(({ kind }) => kind !== "reports_waiting").map(({ kind, message, count }) => ({ kind, message, count })), today, service })),
  operator_overview: read((stats: OverviewStats) => stats),
  operator_health: read((health: EngineHealth) => health),
  operator_list_jobs: read((jobs: EngineJob[]) => jobs.map(job)),
  operator_costs: read((costs: CostSummary) => costs),
  operator_list_compute: read((operators: ComputeOperator[]) => operators),
  operator_list_capabilities: read((capabilities: OfferedCapability[]) => capabilities),
  operator_list_grants: read((grants: Grant[]) => grants.map(({ id, label, funded, allocated, spent }) => ({ id, label, funded, allocated, spent }))),
  operator_list_audit: read((entries: OperatorAuditEntry[]) => entries.map(changed), { only: "changes" }),
  operator_list_findings: read((findings: AgentFinding[]) => findings.map(finding)),
  operator_list_job_claims: read((claims: AgentJobClaim[]) => claims.map(claim)),
};

/** All it may write: what it found, for the people on the team to read, and which job it is looking into, for the other agents. */
export const TEAM_AGENT_POSTS: Readonly<Record<string, Read>> = {
  operator_post_finding: read(finding),
  operator_claim_job: read(claim),
  operator_release_job: read(({ released }: { released: boolean }) => ({ released })),
};

/** What it may change about the service, once an owner let it. `said` is what the record of changes says was done. */
export const TEAM_AGENT_CHANGES: Readonly<Record<string, Read & { said: string }>> = {
  operator_cancel_job: { ...read(job), said: "Job cancelled." },
};

const ALLOWED: ReadonlyMap<string, Read> = new Map([...Object.entries(TEAM_AGENT_READS), ...Object.entries(TEAM_AGENT_POSTS)]);

type Agent = NonNullable<Context["teamAgent"]>;

const changeOpenTo = (operation: string, agent: Pick<Agent, "permissions">) => (onItsOwn(agent.permissions, "jobs") > 0 ? TEAM_AGENT_CHANGES[operation] : undefined);

/** Whether an agent on the team may call an operation, for what the MCP server lists. */
export const openToTeamAgents = (operation: string, agent: Pick<Agent, "permissions">): boolean => ALLOWED.has(operation) || changeOpenTo(operation, agent) !== undefined;

/** Runs an operation for an agent on the team with `run`, or refuses it and notes that for the team page. */
export async function runForTeamAgent(operation: Operation, context: Context, input: Record<string, unknown>, run: (given: Record<string, unknown>) => Promise<unknown>): Promise<unknown> {
  if (!context.teamAgent) throw new ApiError(401, "That key isn't valid, or it has been replaced.", "signed_out");
  const agent = context.teamAgent;
  const change = changeOpenTo(operation.name, agent);
  if (change) {
    return change.show(await recorded(
      {
        audit: () => context.audit,
        operation: operation.name,
        target: typeof input.id === "string" ? input.id : null,
        actor: { userId: agent.id, name: agent.name, deviceId: null, deviceName: null },
        // One it was refused was never a change. Its limit is on the team page instead.
        detail: (ended) => (!("thrown" in ended) ? change.said : ended.thrown instanceof ApiError && ended.thrown.status < 500 ? null : `${FAILED}it didn't go through`),
      },
      async () => {
        try {
          return await run(input);
        } catch (cause) {
          if (cause instanceof ApiError && cause.code === "cancel_limit") await context.teamAgents.noteRefused(agent.id, operation.name);
          throw cause;
        }
      },
    ));
  }
  const allowed = ALLOWED.get(operation.name);
  if (!allowed) {
    await context.teamAgents.noteRefused(agent.id, operation.name);
    throw new ApiError(403, "An agent on the team can't do this. Post what you found with operator_post_finding, and propose the change with it if it is one of those you can.", "not_for_agents");
  }
  return allowed.show(await run({ ...input, ...allowed.held }));
}
