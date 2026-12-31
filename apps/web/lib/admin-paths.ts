import { adminOpenToAll, mayOpenAdminPage, type AdminPage, type InstanceConfig } from "@livepeer/config";
import { MEDIUM_ORDER } from "@livepeer/user-app/studio-mediums";

/** Where each admin page is. */
export const ADMIN_PATHS: Record<AdminPage, string> = {
  home: "/console",
  chat: "/console/chat",
  customers: "/console/customers",
  workspaces: "/console/workspaces",
  jobs: "/console/jobs",
  reports: "/console/reports",
  pricing: "/console/pricing",
  billing: "/console/billing",
  costs: "/console/costs",
  funding: "/console/funding",
  statements: "/console/statements",
  models: "/console/models",
  compute: "/console/compute",
  settings: "/console/settings",
  team: "/console/team",
  activity: "/console/activity",
  alerts: "/console/alerts",
  system: "/console/system",
  connect: "/console/connect",
  api: "/console/api",
  playground: "/console/playground",
};

/**
 * A person's own account in the admin, opened from the menu under their name. It is nobody's to run, so it isn't one
 * of the admin's pages: no entry in the sidebar, and no role needed.
 */
export const ACCOUNT_PATH = "/console/account";

/**
 * Where a person's own account is when nothing says which shell they are in: Studio's if there is one, or else the
 * admin's where that is theirs. Customers of a developer portal have neither, and have it at the top.
 */
export const settingsPath = (config: InstanceConfig): string => (config.surfaces.app ? "/studio/settings" : adminOpenToAll(config) ? ACCOUNT_PATH : "/settings");

/** What each person is told, and how. Under Alerts, so whoever may open one may open the other. */
export const ALERT_SETTINGS_PATH = `${ADMIN_PATHS.alerts}/settings`;

/** Setting up a clearinghouse of the instance's own. Under Funding, so whoever may open one may open the other. */
export const CLEARINGHOUSE_SETUP_PATH = `${ADMIN_PATHS.funding}/clearinghouse`;

/** Costs, customer by customer: where they are listed on an instance that sells nothing. */
export const COSTS_BY_CUSTOMER = `${ADMIN_PATHS.costs}?by=customer`;

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

/** Whether an address is one of a person's own account pages in the admin. */
export const adminAccountAt = (pathname: string): boolean => under(pathname, ACCOUNT_PATH);

/** The admin page an address belongs to, or null when it is none. */
export function adminPageAt(pathname: string): AdminPage | null {
  if (pathname === ADMIN_PATHS.home) return "home";
  const pages = Object.entries(ADMIN_PATHS) as Array<[AdminPage, string]>;
  return pages.find(([page, path]) => page !== "home" && under(pathname, path))?.[0] ?? null;
}

/** Whether someone may open an address in the admin, by what the instance serves and whether they run it. */
export function mayOpenAdmin(pathname: string, config: InstanceConfig, runsInstance: boolean): boolean {
  // Whoever has any of the admin has their own account in it.
  if (adminAccountAt(pathname)) return config.surfaces.console && (runsInstance || adminOpenToAll(config));
  const page = adminPageAt(pathname);
  return config.surfaces.console && page !== null && mayOpenAdminPage(page, config, runsInstance);
}

/**
 * Whether the API view is in the admin alone. It is in the app as well where customers sign in, since they
 * never open the admin.
 */
export const apiViewInAdminOnly = adminOpenToAll;

/** The operator console's pages whose names changed. The rest are where they were, under the console's address. */
const RENAMED: Readonly<Record<string, string>> = { users: "customers", capabilities: "models", grants: "funding", keys: "api" };

/** The developer pages that the admin has pages of its own for. The rest are its API page, where keys are. */
const DEVELOPER_PAGES: Readonly<Record<string, string>> = { models: ADMIN_PATHS.models, playground: ADMIN_PATHS.playground };

/** Developer pages that are now part of the first one, which has the keys and how to use one. */
const MERGED: ReadonlyArray<string> = ["/developers/keys", "/developers/examples"];

/** Create's pages, which were straight under /studio. */
const CREATE_PAGES: ReadonlyArray<string> = [...MEDIUM_ORDER, "live"];

/** Where a page that has moved is now, or null for one that hasn't. Any search after it is the caller's to keep. */
export function movedTo(pathname: string, config: InstanceConfig): string | null {
  const { api, app, mcp } = config.surfaces;
  const account = ["/settings", "/studio/settings", ACCOUNT_PATH].find((prefix) => under(pathname, prefix));
  if (account) {
    // A person's own usage is the admin's Costs page, which shows them theirs.
    if (pathname === `${account}/usage` && adminOpenToAll(config)) return ADMIN_PATHS.costs;
    // Settings were at the top until 18 December 2026. The admin has its own, which whoever opens them there stays in.
    const now = account === ACCOUNT_PATH ? ACCOUNT_PATH : settingsPath(config);
    // Devices became part of Security, everywhere but in Studio, on 27 December 2026.
    const page = now !== "/studio/settings" && pathname === `${account}/devices` ? `${account}/security` : pathname;
    return now === account && page === pathname ? null : page.replace(account, now);
  }
  if (app) {
    // Studio's pages were at the top until 18 December 2026, and Create was the part at /studio.
    if (["/chat", "/characters", "/library"].some((prefix) => under(pathname, prefix))) return `/studio${pathname}`;
    const [, first, medium = ""] = pathname.split("/");
    if (first === "studio" && CREATE_PAGES.includes(medium)) return pathname.replace("/studio", "/studio/create");
  }
  // With nothing to call there is no API page, and the engine's keys are on System.
  if (pathname === "/admin/keys" && config.surfaces.console) return api || mcp ? ADMIN_PATHS.api : ADMIN_PATHS.system;
  // The console was at /operator until 15 December 2026, and at /admin until 18 December 2026.
  const old = ["/operator", "/admin"].find((prefix) => under(pathname, prefix));
  if (old && config.surfaces.console) {
    const [, , page = "", ...rest] = pathname.split("/");
    return page ? ["/console", old === "/operator" ? RENAMED[page] ?? page : page, ...rest].join("/") : ADMIN_PATHS.home;
  }
  // Connecting an agent is in Studio for whoever has it, and in the admin for a team that doesn't.
  if (mcp && (pathname === "/connect" || pathname === "/studio/connect")) {
    if (!app && apiViewInAdminOnly(config)) return ADMIN_PATHS.connect;
    if (pathname === "/connect") return "/studio/connect";
  }
  if (!apiViewInAdminOnly(config)) return MERGED.includes(pathname) && (api || mcp) ? "/developers" : null;
  if (under(pathname, "/developers")) {
    if (!api && !mcp) return null;
    const [, , page = "", ...rest] = pathname.split("/");
    return DEVELOPER_PAGES[page] ? [DEVELOPER_PAGES[page], ...rest].join("/") : ADMIN_PATHS.api;
  }
  return null;
}
