import "server-only";

import { adminOpenToAll, type InstanceConfig } from "@livepeer/config";
import type { DataSource, OperatorClient } from "@livepeer/api-client";
import type { Spender, UserRow } from "@livepeer/operator-console";

import { ADMIN_PATHS } from "../admin-paths";
import { customerRow } from "./user-rows";
import { userRows } from "./users";

const spender = (row: UserRow, page: string | null): Spender[] => (row.spent === null ? [] : [{ id: row.id, name: row.name, href: page && `${page}/${encodeURIComponent(row.id)}`, spent: row.spent, left: row.remaining }]);

/**
 * What each account has spent, for Costs. Where people sign up here they are customers, beside those a backend
 * made and the workspaces. Anywhere else the people who sign in are the team, and only a backend makes customers.
 */
export async function spenders(client: OperatorClient, config: InstanceConfig): Promise<{ customers: Spender[]; people: Spender[] | null; keepsCustomers: boolean; sources: Array<{ name: string; source: DataSource }> }> {
  const { provider } = client;
  const keepsCustomers = provider.features.customers;
  const [{ people, unlinked, sources }, made] = await Promise.all([userRows(client), keepsCustomers ? provider.customers.list() : []]);
  const customers = made.flatMap((customer) => spender(customerRow(customer), ADMIN_PATHS.customers));
  const from = [...sources, ...(keepsCustomers ? [{ name: "customers.list", source: "mock" as const }] : [])];
  if (adminOpenToAll(config)) {
    return { customers, people: [...people.flatMap((row) => spender(row, ADMIN_PATHS.team)), ...unlinked.flatMap((row) => spender(row, null))], keepsCustomers, sources: from };
  }
  const workspaces = (await client.listWorkspaces()).data;
  const shared = workspaces.flatMap(({ id, name, spent, remaining }): Spender[] => (spent === null ? [] : [{ id, name, href: `${ADMIN_PATHS.workspaces}/${encodeURIComponent(id)}`, spent, left: remaining }]));
  const others = unlinked.filter((row) => !workspaces.some(({ id }) => id === row.id)).flatMap((row) => spender(row, null));
  return { customers: [...people.flatMap((row) => spender(row, ADMIN_PATHS.customers)), ...customers, ...shared, ...others], people: null, keepsCustomers: true, sources: from };
}
