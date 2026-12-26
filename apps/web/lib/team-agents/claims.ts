import "server-only";

import type { AgentJobClaim } from "@livepeer/api-client";
import { and, desc, eq, gt, isNull, lte, or, schema, sql, type Database } from "@livepeer/db";

import { storeOver } from "../data/database";
import type { JobClaimAccess } from "../public-api/operations";

const { teamAgents: agents, teamAgentClaims: claims } = schema;

/** How long a job is an agent's before it lapses. One that stopped halfway doesn't keep it for good. */
export const CLAIM_MS = 30 * 60_000;
/** Jobs one agent may have at a time, so it can't keep the rest of the team from everything. */
export const MAX_CLAIMS = 5;

/** A job that can't be taken, in words for the agent, with the code its answer ends with. */
export class ClaimRefused extends Error {
  readonly code: "job_held" | "claim_limit";
  constructor(message: string, code: ClaimRefused["code"]) {
    super(message);
    this.name = "ClaimRefused";
    this.code = code;
  }
}

/** Which job each of the team's agents is looking into (`docs/team-agents.md`, section 8). */
function jobClaimsOver(db: Database, now: () => number): JobClaimAccess {
  const columns = { jobId: claims.jobId, agentId: claims.agentId, agent: agents.name, claimedAt: claims.claimedAt, until: claims.until };
  /** Holds while it hasn't lapsed and its agent's key works. */
  const holding = (at: Date) => and(gt(claims.until, at), isNull(agents.pausedAt), or(isNull(agents.expiresAt), gt(agents.expiresAt, at)));
  const shown = ({ jobId, agent, claimedAt, until }: { jobId: string; agent: string; claimedAt: Date; until: Date }): AgentJobClaim => ({ job_id: jobId, agent, claimed_at: claimedAt.toISOString(), until: until.toISOString() });

  return {
    async list() {
      return (await db.select(columns).from(claims).innerJoin(agents, eq(agents.id, claims.agentId)).where(holding(new Date(now()))).orderBy(desc(claims.claimedAt), desc(claims.jobId))).map(shown);
    },

    async claim(agentId, jobId) {
      const at = new Date(now());
      const until = new Date(at.getTime() + CLAIM_MS);
      return db.transaction(async (tx) => {
        // Claims wait for each other, so two agents asking at once can't both be given the job.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('team_agent_claims'))`);
        const [agent] = await tx.select({ name: agents.name }).from(agents).where(eq(agents.id, agentId));
        if (!agent) return null;
        const held = await tx.select(columns).from(claims).innerJoin(agents, eq(agents.id, claims.agentId)).where(holding(at));
        const current = held.find((claim) => claim.jobId === jobId);
        if (current && current.agentId !== agentId) throw new ClaimRefused(`${current.agent} is looking into this job until ${current.until.toISOString()}. Leave it to them.`, "job_held");
        if (!current && held.filter((claim) => claim.agentId === agentId).length >= MAX_CLAIMS) throw new ClaimRefused(`You have ${MAX_CLAIMS} jobs already. Let go of one with operator_release_job first.`, "claim_limit");
        await tx.delete(claims).where(lte(claims.until, at));
        const claimedAt = current?.claimedAt ?? at;
        await tx.insert(claims).values({ jobId, agentId, claimedAt, until }).onConflictDoUpdate({ target: claims.jobId, set: { agentId, claimedAt, until } });
        return shown({ jobId, agent: agent.name, claimedAt, until });
      });
    },

    async release(agentId, jobId) {
      return (await db.delete(claims).where(and(eq(claims.jobId, jobId), eq(claims.agentId, agentId))).returning({ jobId: claims.jobId })).length > 0;
    },
  };
}

export const jobClaims = storeOver((db) => jobClaimsOver(db, () => Date.now()));
