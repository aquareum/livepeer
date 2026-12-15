import { adminOpenToAll, mayOpenAdminPage, modeOf, type AdminPage, type InstanceConfig } from "@livepeer/config";

/** Where each admin page is. Settings' pages are its tabs, and Compute opens from System. */
export const ADMIN_PATHS: Record<AdminPage, string> = {
  home: "/admin",
  api: "/admin/api",
  usage: "/admin/usage",
  jobs: "/admin/jobs",
  customers: "/admin/customers",
  workspaces: "/admin/workspaces",
  reports: "/admin/reports",
  pricing: "/admin/pricing",
  finance: "/admin/finance",
  settings: "/admin/settings",
  team: "/admin/settings/team",
  billing: "/admin/settings/billing",
  payments: "/admin/settings/payments",
  system: "/admin/settings/system",
  compute: "/admin/settings/compute",
};

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

/** The admin page an address belongs to, or null when it is none. */
export function adminPageAt(pathname: string): AdminPage | null {
  if (pathname === ADMIN_PATHS.home) return "home";
  const pages = (Object.entries(ADMIN_PATHS) as Array<[AdminPage, string]>).filter(([page, path]) => page !== "home" && under(pathname, path));
  // The longest match, so a Settings tab is itself and not Settings.
  return pages.sort(([, a], [, b]) => b.length - a.length)[0]?.[0] ?? null;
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

/** The operator console's old pages, by the first part of their address, and where each went. */
function movedConsolePage(page: string, config: InstanceConfig): string {
  const merchant = modeOf(config) === "merchant";
  switch (page) {
    case "": return ADMIN_PATHS.home;
    case "users": return ADMIN_PATHS.customers;
    case "grants": return ADMIN_PATHS.billing;
    case "billing": return merchant ? ADMIN_PATHS.finance : ADMIN_PATHS.billing;
    case "costs": return merchant ? ADMIN_PATHS.finance : ADMIN_PATHS.usage;
    case "capabilities": return `${ADMIN_PATHS.api}/models`;
    case "keys": return `${ADMIN_PATHS.api}/keys`;
    case "compute": return ADMIN_PATHS.compute;
    case "team": return ADMIN_PATHS.team;
    case "system": return ADMIN_PATHS.system;
    default: return `/admin/${page}`;
  }
}

/** Where a page that has moved is now, or null for one that hasn't. Any search after it is the caller's to keep. */
export function movedTo(pathname: string, config: InstanceConfig): string | null {
  if (under(pathname, "/operator") && config.surfaces.console) {
    const [, , page = "", ...rest] = pathname.split("/");
    return [movedConsolePage(page, config), ...rest].join("/");
  }
  if (!apiViewInAdminOnly(config)) return null;
  const { api, mcp } = config.surfaces;
  if (under(pathname, "/developers")) return api || mcp ? `${ADMIN_PATHS.api}${pathname.slice("/developers".length)}` : null;
  // A person's own usage is the admin's Usage page, which opens on theirs.
  if (pathname === "/settings/usage" && (config.surfaces.app || api || mcp)) return ADMIN_PATHS.usage;
  return null;
}
