import "server-only";

import { CONSOLE_CHAT_ACCOUNT, type KnownActor, type OperatorClient } from "@livepeer/api-client";

/** Display names for accounts: the provider's name for a person or a customer, a shared key's own, else the engine's label, else the id. */
export async function actorNames(client: OperatorClient, actors: KnownActor[]): Promise<Record<string, string>> {
  const users = client.provider.features.users ? await client.provider.identity.listUsers() : [];
  const customers = client.provider.features.customers ? await client.provider.customers.list() : [];
  const shared = (await client.listSharedApiKeys()).data ?? [];
  const names: Record<string, string> = {};
  for (const actor of actors) names[actor.actor_id] = actor.label || actor.name || actor.actor_id;
  for (const user of users) names[user.id] = user.name;
  for (const customer of customers) names[customer.id] = customer.name ?? customer.external_id;
  for (const key of shared) names[key.account_id] = `${key.label} (shared key)`;
  if (names[CONSOLE_CHAT_ACCOUNT]) names[CONSOLE_CHAT_ACCOUNT] = "Console chat";
  return names;
}
