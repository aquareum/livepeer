import "server-only";

import { modeOf, type InstanceConfig } from "@livepeer/config";
import type { EngineHealth, Grant, OwnJob, PersonApiKey } from "@livepeer/api-client";
import type { SetupStep } from "@livepeer/operator-console";

import { ADMIN_PATHS } from "../admin-paths";

/**
 * What a new instance still needs, worked out from what is already there and kept nowhere. A step that is
 * undone later, as when the only key is revoked, comes back.
 */
export function setupSteps({ config, health, grants, keys, ranAnything }: { config: InstanceConfig; health: Pick<EngineHealth, "ready">; grants: ReadonlyArray<Pick<Grant, "funded">> | null; keys: ReadonlyArray<Pick<PersonApiKey, "status">>; ranAnything: boolean }): SetupStep[] {
  const { api, mcp } = config.surfaces;
  // With only the MCP server on there is no code to write: what is left is to connect an agent.
  const last = api
    ? { title: "Make your first call", about: "The API page has one ready to copy.", href: ADMIN_PATHS.api, action: "See how" }
    : mcp
      ? { title: "Connect your agent", about: "Then ask it to make something.", href: ADMIN_PATHS.connect, action: "Connect" }
      : { title: "Run your first job", about: "Generate something in the app.", href: "/", action: "Open the app" };
  return [
    { done: health.ready, title: "Connect the engine", about: "It isn't answering. System says what to check.", href: ADMIN_PATHS.system, action: "Open System" },
    { done: grants === null || grants.some((grant) => Number(grant.funded.amount) > 0), title: "Fund the instance", about: "Jobs are paid for from this, so nothing runs until there is some.", href: ADMIN_PATHS.funding, action: "Open Funding" },
    ...(api
      ? [{ done: ranAnything || keys.some((key) => key.status === "active"), title: "Make your first key", about: modeOf(config) === "merchant" ? "Your app's backend uses it to run jobs." : "Your code uses it to run jobs.", href: ADMIN_PATHS.api, action: "Make a key" }]
      : []),
    { done: ranAnything, ...last },
  ];
}

const startOfToday = (now: number): number => new Date(now).setUTCHours(0, 0, 0, 0);

/** Today, from a person's own jobs. Days are UTC, as they are in the engine's costs. */
export function todayOf(jobs: ReadonlyArray<OwnJob>, now = Date.now()): { spent: number; jobs: number; failed: number } {
  const today = jobs.filter((job) => Date.parse(job.created_at) >= startOfToday(now));
  return { spent: today.reduce((total, job) => total + Number(job.cost_usd ?? 0), 0), jobs: today.length, failed: today.filter((job) => job.state === "failed").length };
}
