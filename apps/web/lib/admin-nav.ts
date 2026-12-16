import type { AdminNavItem } from "@livepeer/operator-console";
import { adminPages, mayOpenAdminPage, modeOf, type InstanceConfig } from "@livepeer/config";

import { ADMIN_PATHS } from "./admin-paths";

/**
 * The admin's sidebar for whoever is signed in: what the instance serves, less what needs a role they don't have.
 * Where nothing is sold, a customer is someone the owner's own product runs jobs for and so one line of what it
 * costs: they are listed in Costs, and their pages belong to it.
 */
export const adminNav = (config: InstanceConfig, runsInstance: boolean): AdminNavItem[] => {
  const selling = modeOf(config) === "merchant";
  return adminPages(config)
    .filter((page) => mayOpenAdminPage(page, config, runsInstance) && (selling || page !== "customers"))
    .map((page) => ({ page, href: ADMIN_PATHS[page], ...(page === "costs" && !selling ? { within: ADMIN_PATHS.customers } : {}) }));
};
