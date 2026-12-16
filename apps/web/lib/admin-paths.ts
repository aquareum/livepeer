import { adminOpenToAll, mayOpenAdminPage, type AdminPage, type InstanceConfig } from "@livepeer/config";

/** Where each admin page is. */
export const ADMIN_PATHS: Record<AdminPage, string> = {
  home: "/admin",
  customers: "/admin/customers",
  workspaces: "/admin/workspaces",
  jobs: "/admin/jobs",
  reports: "/admin/reports",
  pricing: "/admin/pricing",
  billing: "/admin/billing",
  costs: "/admin/costs",
  funding: "/admin/funding",
  models: "/admin/models",
  compute: "/admin/compute",
  settings: "/admin/settings",
  team: "/admin/team",
  system: "/admin/system",
  connect: "/admin/connect",
  api: "/admin/api",
  playground: "/admin/playground",
};

/** Costs, customer by customer: where they are listed on an instance that sells nothing. */
export const COSTS_BY_CUSTOMER = `${ADMIN_PATHS.costs}?by=customer`;

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

/** The admin page an address belongs to, or null when it is none. */
export function adminPageAt(pathname: string): AdminPage | null {
  if (pathname === ADMIN_PATHS.home) return "home";
  const pages = Object.entries(ADMIN_PATHS) as Array<[AdminPage, string]>;
  return pages.find(([page, path]) => page !== "home" && under(pathname, path))?.[0] ?? null;
}

/** Whether someone may open an address in the admin, by what the instance serves and whether they run it. */
export function mayOpenAdmin(pathname: string, config: InstanceConfig, runsInstance: boolean): boolean {
  const page = adminPageAt(pathname);
  return config.surfaces.console && page !== null && mayOpenAdminPage(page, config, runsInstance);
}

/**
 * Whether the API view is in the admin alone. It is in the app as well where customers sign in, since they
 * never open the admin.
 */
export const apiViewInAdminOnly = adminOpenToAll;

/** The operator console's pages whose names changed. The rest are where they were, under the admin's address. */
const RENAMED: Readonly<Record<string, string>> = { users: "customers", capabilities: "models", grants: "funding", keys: "api" };

/** The developer pages that the admin has pages of its own for. The rest are its API page, where keys are. */
const DEVELOPER_PAGES: Readonly<Record<string, string>> = { models: ADMIN_PATHS.models, playground: ADMIN_PATHS.playground };

/** Developer pages that are now part of the first one, which has the keys and how to use one. */
const MERGED: ReadonlyArray<string> = ["/developers/keys", "/developers/examples"];

/** Where a page that has moved is now, or null for one that hasn't. Any search after it is the caller's to keep. */
export function movedTo(pathname: string, config: InstanceConfig): string | null {
  if (under(pathname, "/operator") && config.surfaces.console) {
    const [, , page = "", ...rest] = pathname.split("/");
    return page ? ["/admin", RENAMED[page] ?? page, ...rest].join("/") : ADMIN_PATHS.home;
  }
  const { api, mcp } = config.surfaces;
  // With nothing to call there is no API page, and the engine's keys are on System.
  if (pathname === "/admin/keys" && config.surfaces.console) return api || mcp ? ADMIN_PATHS.api : ADMIN_PATHS.system;
  // Connecting an agent is in the app for whoever has one, and in the admin for a team that doesn't.
  if (pathname === "/connect" && mcp && !config.surfaces.app && apiViewInAdminOnly(config)) return ADMIN_PATHS.connect;
  if (!apiViewInAdminOnly(config)) return MERGED.includes(pathname) && (api || mcp) ? "/developers" : null;
  if (under(pathname, "/developers")) {
    if (!api && !mcp) return null;
    const [, , page = "", ...rest] = pathname.split("/");
    return DEVELOPER_PAGES[page] ? [DEVELOPER_PAGES[page], ...rest].join("/") : ADMIN_PATHS.api;
  }
  // A person's own usage is the admin's Costs page, which shows them theirs.
  if (pathname === "/settings/usage" && (config.surfaces.app || api || mcp)) return ADMIN_PATHS.costs;
  return null;
}
