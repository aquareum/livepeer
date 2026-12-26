import "server-only";

import { adminOpenToAll, modeOf, pricingOf, type InstanceConfig } from "@livepeer/config";
import type { EngineHealth, Grant, OwnJob, PersonApiKey } from "@livepeer/api-client";
import type { SetupStep } from "@livepeer/console";

import { ADMIN_PATHS, ALERT_SETTINGS_PATH } from "../admin-paths";

/** The markup an instance starts with, in both presets. */
const USUAL_MARKUP = 1.3;

/**
 * What is left before an instance that sells has anyone to sell to. Once someone can join, the prices they
 * meet are the owner's choice, the usual markup included, so that step is done too.
 */
function sellingSteps(config: InstanceConfig, customers: boolean): SetupStep[] {
  const signInHere = !adminOpenToAll(config);
  const joined = customers || (signInHere && config.auth?.signUp === "open");
  const { default: markup, perApp } = pricingOf(config);
  return [
    { done: joined || markup !== USUAL_MARKUP || Object.keys(perApp).length > 0, title: "Set your prices", about: `Customers pay the network's price times ${markup}, unless you change it.`, href: ADMIN_PATHS.models, action: "Open Models" },
    signInHere
      ? { done: joined, title: "Let people join", about: "Invite the first few, or let anyone sign up in Settings.", href: ADMIN_PATHS.customers, action: "Invite someone" }
      : { done: joined, title: "Add your first customer", about: "Your app's backend can add them too.", href: ADMIN_PATHS.customers, action: "Open Customers" },
  ];
}

/**
 * What a new instance still needs, worked out from what is already there and kept nowhere. A step that is
 * undone later, as when the only key is revoked, comes back.
 */
export function setupSteps({ config, health, grants, keys, ranAnything, email, customers, newPeople }: { config: InstanceConfig; health: Pick<EngineHealth, "ready">; grants: ReadonlyArray<Pick<Grant, "funded">> | null; keys: ReadonlyArray<Pick<PersonApiKey, "status">>; ranAnything: boolean; /** Whether the instance can send email. */ email: boolean; /** Whether anyone is a customer yet. Null where the instance doesn't sell, or can't tell. */ customers: boolean | null; /** Whether what new people start with is chosen. Null where this instance gives out no budgets. */ newPeople: boolean | null }): SetupStep[] {
  const { api, mcp } = config.surfaces;
  // With only the MCP server on there is no code to write: what is left is to connect an agent.
  const last = api
    ? { title: "Make your first call", about: "The API page has one ready to copy.", href: ADMIN_PATHS.api, action: "See how" }
    : mcp
      ? { title: "Connect your agent", about: "Then ask it to make something.", href: ADMIN_PATHS.connect, action: "Connect" }
      : { title: "Run your first job", about: "Generate something in Studio.", href: "/studio", action: "Open Studio" };
  return [
    { done: health.ready, title: "Connect the engine", about: "It isn't answering. System says what to check.", href: ADMIN_PATHS.system, action: "Open System" },
    { done: grants === null || grants.some((grant) => Number(grant.funded.amount) > 0), title: "Fund the instance", about: "Jobs are paid for from this, so nothing runs until there is some.", href: ADMIN_PATHS.funding, action: "Open Funding" },
    // Someone with no budget can run nothing, whoever they are. An instance that runs jobs by shared keys alone needs none.
    ...(newPeople === null ? [] : [{ done: newPeople || ranAnything, title: "Give people a budget", about: "Everyone who signs in starts with it, you included. Until it's set, nobody can run anything.", href: ADMIN_PATHS.funding, action: "Open Funding" }]),
    ...(api
      ? [{ done: ranAnything || keys.some((key) => key.status === "active"), title: "Make your first key", about: modeOf(config) === "merchant" ? "Your app's backend uses it to run jobs." : "Your code uses it to run jobs.", href: ADMIN_PATHS.api, action: "Make a key" }]
      : []),
    { done: ranAnything, ...last },
    ...(customers === null ? [] : sellingSteps(config, customers)),
    { done: email, optional: true, title: "Get alerts by email", about: "Hear when funds run low or the engine stops. Optional.", href: ALERT_SETTINGS_PATH, action: "Set up email" },
  ];
}

const startOfToday = (now: number): number => new Date(now).setUTCHours(0, 0, 0, 0);

/** Today, from a person's own jobs. Days are UTC, as they are in the engine's costs. */
export function todayOf(jobs: ReadonlyArray<OwnJob>, now = Date.now()): { spent: number; jobs: number; failed: number } {
  const today = jobs.filter((job) => Date.parse(job.created_at) >= startOfToday(now));
  return { spent: today.reduce((total, job) => total + Number(job.cost_usd ?? 0), 0), jobs: today.length, failed: today.filter((job) => job.state === "failed").length };
}
