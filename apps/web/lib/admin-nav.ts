import type { AdminNavItem } from "@livepeer/console";
import { adminPages, mayOpenAdminPage, modeOf, type InstanceConfig } from "@livepeer/config";

import { ADMIN_PATHS } from "./admin-paths";

/**
 * The admin's sidebar for whoever is signed in: what the instance serves, less what needs a role they don't have.
 * Where nothing is sold, a customer is someone the owner's own product runs jobs for and so one line of what it
 * costs: they are listed in Costs, and their pages belong to it. Where everyone works in a workspace, `workspaces`,
 * the customers are on that page with the company's own. Everywhere else there are none to list.
 */
export const adminNav = (config: InstanceConfig, runsInstance: boolean, workspaces = false): AdminNavItem[] => {
  const selling = modeOf(config) === "merchant";
  const listed = !selling ? "costs" : workspaces ? "workspaces" : "customers";
  return adminPages(config)
    .filter((page) => mayOpenAdminPage(page, config, runsInstance) && (!["customers", "workspaces"].includes(page) || page === listed))
    .map((page) => ({ page, href: ADMIN_PATHS[page], ...(page === listed && page !== "customers" ? { within: ADMIN_PATHS.customers } : {}) }));
};
