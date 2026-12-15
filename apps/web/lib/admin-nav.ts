import type { AdminEntry, AdminNavItem } from "@livepeer/operator-console";
import { mayOpenAdminPage, type AdminPage, type InstanceConfig } from "@livepeer/config";

import { ADMIN_PATHS } from "./admin-paths";

/** The sidebar's entries, in order. Settings' own pages are tabs of it, and Compute opens from System. */
const ENTRIES: ReadonlyArray<AdminEntry & AdminPage> = ["home", "api", "usage", "jobs", "customers", "workspaces", "reports", "pricing", "finance", "settings"];

const SETTINGS: ReadonlyArray<[AdminPage, string]> = [["settings", "General"], ["team", "Team"], ["billing", "Billing"], ["payments", "Payments"], ["system", "System"]];

/** The admin's sidebar for whoever is signed in: what the instance serves, less what needs a role they don't have. */
export const adminNav = (config: InstanceConfig, runsInstance: boolean): AdminNavItem[] =>
  ENTRIES.filter((page) => mayOpenAdminPage(page, config, runsInstance)).map((page) => ({ page, href: ADMIN_PATHS[page] }));

/** Settings' tabs, for those who run the instance. */
export const settingsTabs = (config: InstanceConfig): Array<{ href: string; label: string }> =>
  SETTINGS.filter(([page]) => mayOpenAdminPage(page, config, true)).map(([page, label]) => ({ href: ADMIN_PATHS[page], label }));

/** The API view's tabs in the admin. The playground and the examples are API code, so they need the API on. */
export function apiTabs({ surfaces }: InstanceConfig): Array<{ href: string; label: string }> {
  const at = (page: string, label: string) => ({ href: `${ADMIN_PATHS.api}${page}`, label });
  return [at("", "Overview"), at("/keys", "Keys"), at("/models", "Models and services"), ...(surfaces.api ? [at("/playground", "Playground"), at("/examples", "Examples")] : [])];
}
