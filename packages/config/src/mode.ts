import type { InstanceConfig } from "./generated";

/** Who pays for what an instance runs: its owner, or the people who use it. */
export type PaymentsMode = "owner" | "merchant";

type ModeInput = Pick<InstanceConfig, "surfaces" | "auth" | "payments">;

const signUpOf = (config: ModeInput) => config.auth?.signUp ?? "open";

/**
 * The mode an instance runs in. A config that names none was deployed before there were modes: with the app
 * it sells, and without it the owner pays. The exception is an instance with no app that still takes new
 * accounts, the retired developer portal. It sells access, so it keeps its markup.
 */
export function modeOf(config: ModeInput): PaymentsMode {
  return config.payments?.mode ?? (config.surfaces.app || signUpOf(config) === "open" ? "merchant" : "owner");
}

/** An instance with no app on the web where strangers still make accounts. Only a config that names no mode can be one. */
const strangersSignUp = (config: ModeInput): boolean => !config.payments?.mode && !config.surfaces.app && signUpOf(config) === "open";

/** The developer portal: no app, and anyone can make an account for the API. It still runs, and new ones are refused. */
export function isRetiredPortal(config: ModeInput): boolean {
  return strangersSignUp(config) && (config.surfaces.api || config.surfaces.mcp);
}

/** What is wrong with the mode a config names. A config that names none is never refused. */
export function modeIssues(config: ModeInput): Array<{ path: string; message: string }> {
  const mode = config.payments?.mode;
  if (!mode || signUpOf(config) !== "open") return [];
  if (mode === "owner") return [{ path: "/auth/signUp", message: 'can\'t be "open" while payments.mode is "owner": anyone could sign up and spend your money. Use "invite" or "closed"' }];
  if (!config.surfaces.app) return [{ path: "/auth/signUp", message: 'can\'t be "open" with Studio off: people would have nowhere to sign in to. Turn Studio on (surfaces.app), or use "invite" or "closed"' }];
  return [];
}

/** The admin's pages, by what they are and not by address. */
export type AdminPage =
  | "home" | "chat" | "customers" | "workspaces" | "jobs" | "reports"
  | "connect" | "api" | "playground"
  | "pricing" | "billing" | "costs" | "funding" | "statements"
  | "models" | "compute"
  | "settings" | "team" | "activity" | "alerts" | "system";

/** The pages someone who signs in but doesn't run the instance may open, where the admin is theirs too. */
const EVERYONE: ReadonlyArray<AdminPage> = ["home", "jobs", "costs"];
/** And those that are theirs while there is an API or an MCP server to call. */
const CALLERS: ReadonlyArray<AdminPage> = ["models", "playground", "connect", "api"];

/**
 * Whether everyone who signs in may open the admin. Not where customers sign in, which is a merchant
 * instance with the app, on the web or on phones, or one where strangers sign up: to them it doesn't exist.
 */
export function adminOpenToAll(config: ModeInput): boolean {
  return config.surfaces.console && !strangersSignUp(config) && (modeOf(config) === "owner" || !(config.surfaces.app || config.surfaces.mobile === true));
}

/** Whether people have Studio here, on the web or on phones. */
export const servesStudio = ({ surfaces }: Pick<InstanceConfig, "surfaces">): boolean => surfaces.app || surfaces.mobile === true;

/** Whether anyone can report something here: wherever something can be made, in Studio, over the API or by an agent. */
export const takesReports = (config: Pick<InstanceConfig, "surfaces">): boolean => servesStudio(config) || config.surfaces.api || config.surfaces.mcp;

/** Every admin page an instance serves, in the sidebar's order. The guard is built from this, and the sidebar from all but what it folds away. */
export function adminPages(config: ModeInput & Pick<InstanceConfig, "content">): AdminPage[] {
  const merchant = modeOf(config) === "merchant";
  const { app, api, mcp } = config.surfaces;
  return [
    "home", "chat", "customers",
    ...(merchant && app ? (["workspaces"] as const) : []),
    "jobs",
    ...(takesReports(config) ? (["reports"] as const) : []),
    ...(mcp ? (["connect"] as const) : []),
    ...(api || mcp ? (["api"] as const) : []),
    "playground",
    ...(merchant ? (["pricing", "billing"] as const) : []),
    "costs", "funding", "statements", "models", "compute", "settings", "team", "activity", "alerts", "system",
  ];
}

/** Whether someone may open an admin page: the instance has it, and it is theirs by role or by the mode. */
export function mayOpenAdminPage(page: AdminPage, config: ModeInput & Pick<InstanceConfig, "content">, runsInstance: boolean): boolean {
  const { api, mcp } = config.surfaces;
  const theirs = EVERYONE.includes(page) || ((api || mcp) && CALLERS.includes(page));
  return adminPages(config).includes(page) && (runsInstance || (adminOpenToAll(config) && theirs));
}

/** The markup rule an instance prices by. An owner pays the network's price, so every markup is 1. Only customers are ever shown credits. */
export function pricingOf(config: ModeInput & Pick<InstanceConfig, "pricing">): { creditsPerUsd: number; default: number; perApp: Record<string, number>; inDollars: boolean; inCredits: boolean } {
  const { creditsPerUsd = 100, markup, showCredits = false } = config.pricing ?? {};
  return modeOf(config) === "owner" ? { creditsPerUsd, default: 1, perApp: {}, inDollars: true, inCredits: false } : { creditsPerUsd, default: markup?.default ?? 1.3, perApp: markup?.perApp ?? {}, inDollars: false, inCredits: showCredits };
}
