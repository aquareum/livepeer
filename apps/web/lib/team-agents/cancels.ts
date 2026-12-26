import "server-only";

import { LONG_WAIT_S, type JobCancellation } from "@livepeer/api-client";
import { onItsOwn, permissionsWith } from "@livepeer/api-client/proposals";
import { and, count, eq, gt, lte, schema, sql, type Database } from "@livepeer/db";

import { storeOver } from "../data/database";
import { buildOperatorClient } from "../operator/client";
import type { JobCancelAccess } from "../public-api/operations";

const { teamAgents: agents, teamAgentClaims: claims, teamAgentCancels: cancels } = schema;

const DAY_MS = 24 * 60 * 60_000;

/** A job an agent can't cancel now, in words for the agent, with the code its answer ends with. */
export class CancelRefused extends Error {
  readonly code: "job_not_waiting" | "job_not_stuck" | "claim_first" | "cancel_limit";
  constructor(message: string, code: CancelRefused["code"]) {
    super(message);
    this.name = "CancelRefused";
    this.code = code;
  }
}

/**
 * Cancelling a stuck job for an agent on the team (`docs/team-agents.md`, section 9). `send` holds the engine's admin
 * token, and is called only once everything here allows it.
 */
export function jobCancelsOver(db: Database, now: () => number, send: (jobId: string) => Promise<JobCancellation>): JobCancelAccess {
  return {
    async cancel(agentId, job) {
      const at = new Date(now());
      if (job.state !== "queued") throw new CancelRefused("This job isn't waiting any more, so there is nothing to cancel.", "job_not_waiting");
      if (at.getTime() - Date.parse(job.created_at) < LONG_WAIT_S * 1000) throw new CancelRefused(`This job has waited less than ${LONG_WAIT_S / 60} minutes. Give it time.`, "job_not_stuck");
      const taken = await db.transaction(async (tx) => {
        // Waits for the other agents' claims and cancels, so neither the job nor the last one of the day can go twice.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('team_agent_claims'))`);
        const [agent] = await tx.select({ permissions: agents.permissions }).from(agents).where(eq(agents.id, agentId));
        if (!agent) return false;
        const limit = onItsOwn(permissionsWith(agent.permissions), "jobs");
        const [claim] = await tx.select({ jobId: claims.jobId }).from(claims).where(and(eq(claims.jobId, job.id), eq(claims.agentId, agentId), gt(claims.until, at)));
        if (!claim) throw new CancelRefused("Take this job with operator_claim_job first.", "claim_first");
        await tx.delete(cancels).where(lte(cancels.at, new Date(at.getTime() - DAY_MS)));
        const [used] = await tx.select({ value: count() }).from(cancels).where(eq(cancels.agentId, agentId));
        if ((used?.value ?? 0) >= limit) throw new CancelRefused(`You have cancelled ${limit} jobs in 24 hours, which is your limit. Tell the team with operator_post_finding.`, "cancel_limit");
        await tx.insert(cancels).values({ jobId: job.id, agentId, at }).onConflictDoUpdate({ target: cancels.jobId, set: { agentId, at } });
        return true;
      });
      if (!taken) return null;
      // Counted before it is sent, and still counted when no answer comes back: it may have been cancelled.
      const ended = await send(job.id);
      if (!ended.cancelled) await db.delete(cancels).where(eq(cancels.jobId, job.id));
      return ended;
    },
  };
}

export const jobCancels = storeOver((db) => jobCancelsOver(db, () => Date.now(), async (id) => (await (await buildOperatorClient()).cancelJob(id)).data));
