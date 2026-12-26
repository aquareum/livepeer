import "server-only";

import type { EngineHealth, EngineJob, ServiceAlert } from "@livepeer/api-client";
import type { ConsoleAlert } from "@livepeer/console";

import { ADMIN_PATHS } from "../admin-paths";
import { serviceAlerts } from "../alerts/service-alerts";
import { instance } from "../instance";
import { reportDesk } from "../moderation";
import { waitingReports } from "../moderation/filing";
import { FAILURES_WINDOW } from "../public-api/operations";
import { agentFindings } from "../team-agents/findings";
import { buildReaderClient } from "./client";
import { keptStanding } from "./funding";

/** Every open console asks each minute, so the engine is asked once for all of them. */
const KEPT_MS = 30_000;

type Service = { health: EngineHealth | null; jobs: EngineJob[] | null };
let kept: { at: number; service: Promise<Service> } | null = null;

function keptService(now: number): Promise<Service> {
  if (kept && now - kept.at < KEPT_MS) return kept.service;
  const service = buildReaderClient().then(async (client) => {
    const [health, jobs] = await Promise.all([client.getEngineHealth().then(({ data }) => data, () => null), client.listJobs(FAILURES_WINDOW).then(({ data }) => data, () => null)]);
    return { health, jobs };
  });
  const entry = { at: now, service };
  kept = entry;
  // An engine that didn't answer is asked again by the next to look.
  const forget = () => {
    if (kept === entry) kept = null;
  };
  service.then(({ health }) => (health ? undefined : forget()), forget);
  return service;
}

/** Where each thing is dealt with on the web. */
const WHERE: Record<ServiceAlert["kind"], string> = {
  engine_unreachable: ADMIN_PATHS.system,
  engine_not_ready: ADMIN_PATHS.system,
  discovery_stale: ADMIN_PATHS.system,
  costs_not_synced: ADMIN_PATHS.system,
  jobs_failing: `${ADMIN_PATHS.jobs}?status=failed`,
  jobs_waiting: ADMIN_PATHS.jobs,
  funds_low: ADMIN_PATHS.funding,
  reports_waiting: ADMIN_PATHS.reports,
  agent_key_ending: ADMIN_PATHS.team,
};

/** What is wrong with the service and what the team's agents found, as one list. Callers must have checked the operator role first. */
async function alertsKept(which: "open" | "done"): Promise<ConsoleAlert[]> {
  const [service, findings] = await Promise.all([serviceAlerts().list(which === "open" ? "open" : "ended"), agentFindings().list(which === "open" ? "open" : "closed")]);
  const all: ConsoleAlert[] = [
    ...service.map(({ id, kind, message, started_at, ended_at }) => ({ from: "service" as const, id, kind, title: message, started_at, ended_at, href: WHERE[kind] })),
    ...findings.map((finding) => ({ from: "agent" as const, id: finding.id, title: finding.title, started_at: finding.created_at, ended_at: finding.closed_at, finding })),
  ];
  // Open, the service comes first: it stops everyone. Done, whatever ended last does.
  return which === "open" ? all : all.sort((a, b) => Date.parse(b.ended_at ?? b.started_at) - Date.parse(a.ended_at ?? a.started_at));
}

export const doneAlerts = (): Promise<ConsoleAlert[]> => alertsKept("done");

/** Everything open now, read afresh, in the order the console shows it. */
export async function openAlerts(now = Date.now()): Promise<ConsoleAlert[]> {
  const [service, funds, waiting] = await Promise.all([
    keptService(now),
    keptStanding(now).catch(() => null),
    instance().then((config) => waitingReports(reportDesk(), config)),
  ]);
  await serviceAlerts().note({ ...service, funds, waiting: waiting.all });
  return alertsKept("open");
}

/** Forgets what the engine last said, for tests. */
export function forgetService(): void {
  kept = null;
}
