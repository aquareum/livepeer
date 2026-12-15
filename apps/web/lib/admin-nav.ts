import type { AdminNavItem } from "@livepeer/operator-console";
import { adminPages, mayOpenAdminPage, type InstanceConfig } from "@livepeer/config";

import { ADMIN_PATHS } from "./admin-paths";

/** The admin's sidebar for whoever is signed in: what the instance serves, less what needs a role they don't have. */
export const adminNav = (config: InstanceConfig, runsInstance: boolean): AdminNavItem[] =>
  adminPages(config).filter((page) => mayOpenAdminPage(page, config, runsInstance)).map((page) => ({ page, href: ADMIN_PATHS[page] }));

/** The API page's tabs. The playground and the examples are API code, so with the API off there is only the overview. */
export function apiTabs({ surfaces }: InstanceConfig): Array<{ href: string; label: string }> {
  const at = (page: string, label: string) => ({ href: `${ADMIN_PATHS.api}${page}`, label });
  return [at("", "Quick start"), ...(surfaces.api ? [at("/playground", "Playground"), at("/examples", "Examples")] : [])];
}
