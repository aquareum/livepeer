import type { AdminNavItem } from "@livepeer/operator-console";
import { adminPages, mayOpenAdminPage, type InstanceConfig } from "@livepeer/config";

import { ADMIN_PATHS } from "./admin-paths";

/** The admin's sidebar for whoever is signed in: what the instance serves, less what needs a role they don't have. */
export const adminNav = (config: InstanceConfig, runsInstance: boolean): AdminNavItem[] =>
  adminPages(config).filter((page) => mayOpenAdminPage(page, config, runsInstance)).map((page) => ({ page, href: ADMIN_PATHS[page] }));
