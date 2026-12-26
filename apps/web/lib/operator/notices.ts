import "server-only";

import type { EngineHealth, EngineJob, OperatorAttention } from "@livepeer/api-client";
import type { ConsoleNotices } from "@livepeer/console";

import { ADMIN_PATHS } from "../admin-paths";
import { instance } from "../instance";
import { reportDesk } from "../moderation";
import { waitingReports } from "../moderation/filing";
import { FAILURES_WINDOW, attentionIn } from "../public-api/operations";
import { agentFindings } from "../team-agents/findings";
import { buildReaderClient } from "./client";
import { keptStanding } from "./funding";

/** Every open console asks each minute, so the engine is asked once for all of them. */
const KEPT_MS = 30_000;

type Service = { health: EngineHealth; jobs: EngineJob[] };
let kept: { at: number; service: Promise<Service> } | null = null;

function keptService(now: number): Promise<Service> {
  if (kept && now - kept.at < KEPT_MS) return kept.service;
  const service = buildReaderClient().then(async (client) => {
    const [health, jobs] = await Promise.all([client.getEngineHealth(), client.listJobs(FAILURES_WINDOW)]);
    return { health: health.data, jobs: jobs.data };
  });
  kept = { at: now, service };
  return service;
}

/** Where each thing is dealt with on the web. */
const WHERE: Record<OperatorAttention["kind"], string> = {
  engine_not_ready: ADMIN_PATHS.system,
  discovery_stale: ADMIN_PATHS.system,
  costs_not_synced: ADMIN_PATHS.system,
  jobs_failing: `${ADMIN_PATHS.jobs}?status=failed`,
  jobs_waiting: ADMIN_PATHS.jobs,
  funds_low: ADMIN_PATHS.funding,
  reports_waiting: ADMIN_PATHS.reports,
};

/**
 * What the console's bell holds: what Status says is wrong, in the same words, and what the agents on the team found.
 * Callers must have checked the operator role first.
 */
export async function consoleNotices(now = Date.now()): Promise<ConsoleNotices> {
  const [service, funds, waiting, open, done] = await Promise.all([
    keptService(now).catch(() => null),
    keptStanding(now).catch(() => null),
    instance().then((config) => waitingReports(reportDesk(), config)),
    agentFindings().list("open"),
    agentFindings().list("closed"),
  ]);
  const attention = attentionIn(service, funds, waiting.all, now).map(({ kind, message }) => ({ kind, message, href: WHERE[kind] }));
  return { attention: service ? attention : [{ kind: "engine_unreachable", message: "The engine can't be reached", href: ADMIN_PATHS.system }, ...attention], open, done: done.slice(0, 20) };
}

/** Forgets what the engine last said, for tests. */
export function forgetService(): void {
  kept = null;
}
