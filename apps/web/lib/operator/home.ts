import "server-only";

import { adminOpenToAll, type InstanceConfig } from "@livepeer/config";
import type { EngineHealth, Grant, OwnJob } from "@livepeer/api-client";
import type { SetupStep } from "@livepeer/console";

import { ADMIN_PATHS, CLEARINGHOUSE_SETUP_PATH } from "../admin-paths";
import { pricingFor } from "../pricing";

/** The markup an instance starts with, in both presets. */
const USUAL_MARKUP = 1.3;

/**
 * What is left before an instance that sells has anyone to sell to. Once someone can join, the prices they
 * meet are the owner's choice, the usual markup included, so that step is done too.
 */
function sellingSteps(config: InstanceConfig, customers: boolean, takesCards: boolean): SetupStep[] {
  const signInHere = !adminOpenToAll(config);
  const joined = customers || (signInHere && config.auth?.signUp === "open");
  const { default: markup, perApp = {}, keptBack } = pricingFor(config);
  return [
    { done: joined || markup !== USUAL_MARKUP || Object.keys(perApp).length > 0, title: "Set your prices", about: `Customers pay the network's price times ${markup}, unless you change it.`, ...(keptBack ? { href: ADMIN_PATHS.pricing, action: "Open Pricing" } : { href: ADMIN_PATHS.models, action: "Open Models" }) },
    ...(keptBack ? [{ done: takesCards, title: "Take cards", about: "Connect your Stripe account, so customers can buy credits.", href: ADMIN_PATHS.pricing, action: "Open Pricing" }] : []),
    signInHere
      ? { done: joined, title: "Let people join", about: "Invite the first few, or let anyone sign up in Settings.", href: ADMIN_PATHS.customers, action: "Invite someone" }
      : { done: joined, title: "Add your first customer", about: "Your app's backend can add them too.", href: ADMIN_PATHS.customers, action: "Open Customers" },
  ];
}

export interface SetupInput {
  config: InstanceConfig;
  health: Pick<EngineHealth, "ready">;
  /** Null when they couldn't be read, which isn't said to be missing money. */
  grants: ReadonlyArray<Pick<Grant, "funded">> | null;
  ranAnything: boolean;
  /** Whether anyone is a customer yet. Null where the instance doesn't sell, or can't tell. */
  customers: boolean | null;
  /** Whether customers can buy credits by card. */
  takesCards?: boolean;
  /** Whether what new people start with is chosen. Null where this instance gives out no budgets. */
  newPeople: boolean | null;
  /** Setting up a clearinghouse of the instance's own, where nothing pays for jobs until it is done, and whether it has begun. */
  clearinghouse: { begun: boolean } | null;
}

/**
 * What a new instance still needs, worked out from what is already there and kept nowhere: something to pay for jobs
 * with, and one job run. The engine is a step only while it isn't answering, which nothing gets past.
 */
export function setupSteps({ config, health, grants, ranAnything, customers, takesCards = false, newPeople, clearinghouse }: SetupInput): SetupStep[] {
  const money = !clearinghouse && (grants === null || grants.some((grant) => Number(grant.funded.amount) > 0));
  // Someone with no budget can run nothing, whoever they are. An instance that runs jobs by shared keys alone needs none.
  const budget = newPeople !== false || ranAnything;
  const title = "Set up payments";
  return [
    ...(health.ready ? [] : [{ done: false, title: "Start the engine", about: "It isn't answering. System says what to check.", href: ADMIN_PATHS.system, action: "Open System" }]),
    clearinghouse
      ? { done: false, title, about: "Choose how much this instance can spend on jobs, then send ETH to pay for them.", href: CLEARINGHOUSE_SETUP_PATH, action: clearinghouse.begun ? "Continue" : "Set up" }
      : money
        ? { done: budget, title, about: "There's money to spend. Now choose how much each new person gets, you included.", href: ADMIN_PATHS.funding, action: "Choose amount" }
        : { done: false, title, about: "Jobs are paid for from this instance's funding, and there is none yet.", href: ADMIN_PATHS.funding, action: "Open Funding" },
    { done: ranAnything, title: "Run your first job", about: "Pick a model and see what it makes.", href: ADMIN_PATHS.playground, action: "Open Playground" },
    ...(customers === null ? [] : sellingSteps(config, customers, takesCards)),
  ];
}

const startOfToday = (now: number): number => new Date(now).setUTCHours(0, 0, 0, 0);

/** Today, from a person's own jobs. Days are UTC, as they are in the engine's costs. */
export function todayOf(jobs: ReadonlyArray<OwnJob>, now = Date.now()): { spent: number; jobs: number; failed: number } {
  const today = jobs.filter((job) => Date.parse(job.created_at) >= startOfToday(now));
  return { spent: today.reduce((total, job) => total + Number(job.cost_usd ?? 0), 0), jobs: today.length, failed: today.filter((job) => job.state === "failed").length };
}
