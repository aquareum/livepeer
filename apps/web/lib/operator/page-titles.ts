import "server-only";

import { operatorApi } from "./client";
import { namesOf } from "./users";

/*
 * What a page about one account is called in the browser's tab: whose it is. Each falls back to the kind of
 * page it is when the name can't be read, so a tab is never blank.
 */

export async function personTitle(id: string): Promise<string> {
  const name = (await namesOf(await operatorApi(), [id]).catch(() => new Map<string, string>())).get(id);
  return name || "Person";
}

export async function customerTitle(id: string): Promise<string> {
  const { provider } = await operatorApi();
  const customer = provider.features.customers ? await provider.customers.get(id).catch(() => null) : null;
  // Anyone else's page is a person's, under Team or, where the instance sells, as someone who signed up.
  return customer ? customer.name ?? customer.external_id : personTitle(id);
}

export async function workspaceTitle(id: string): Promise<string> {
  const workspace = await (await operatorApi()).getWorkspace(id).catch(() => null);
  return workspace?.data?.name || "Workspace";
}
