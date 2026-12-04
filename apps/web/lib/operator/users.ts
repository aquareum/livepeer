import "server-only";

import { DirectoryRefused, type Allocation, type DataSource, type KnownActor, type OperatorClient, type Person, type Plan, type ProviderUser } from "@livepeer/api-client";

import { peopleDirectory } from "../auth/people";
import { joinUserRows, matchesUser, type JoinedUsers } from "./user-rows";

/** How many people one page of the list shows. */
export const USERS_SHOWN = 200;

/** Whether names and emails could be read: from the provider, from sign-in, or not at all and why. */
export type PeopleSource = "provider" | "sign-in" | "not_allowed" | "unavailable" | "none";

const asUser = (person: Person): ProviderUser => ({ id: person.id, name: person.name, email: person.email, role: "user", status: "active", created_at: person.joined_at ?? "" });

/** Whose names and emails there are to show, and from where. */
async function names(client: OperatorClient, search: string, only: string | undefined): Promise<{ users: ProviderUser[]; listsUsers: boolean; from: PeopleSource }> {
  const { provider } = client;
  if (provider.features.users) return { users: await provider.identity.listUsers(), listsUsers: true, from: "provider" };
  const directory = await peopleDirectory();
  if (!directory) return { users: [], listsUsers: false, from: "none" };
  try {
    const found = only ? [await directory.get(only)].filter((entry): entry is Person => entry !== null) : await directory.list({ ...(search ? { search } : {}), max: USERS_SHOWN });
    return { users: found.map(asUser), listsUsers: true, from: "sign-in" };
  } catch (cause) {
    if (!(cause instanceof DirectoryRefused)) throw cause;
    return { users: [], listsUsers: false, from: cause.reason };
  }
}

/**
 * The people on this instance joined with their engine accounts, budgets and plans, and the engine accounts no one
 * owns. Names and emails come from the payment provider when it keeps people, or else from sign-in. `search`
 * narrows the list; `only` reads one person.
 */
export async function userRows(client: OperatorClient, options: { search?: string; only?: string } = {}): Promise<JoinedUsers & { sources: Array<{ name: string; source: DataSource }>; people: JoinedUsers["people"]; from: PeopleSource }> {
  const { provider } = client;
  const search = options.search?.trim() ?? "";
  const [actors, named] = await Promise.all([client.listActors(), names(client, search, options.only)]);
  const { users, listsUsers, from } = named;
  const actorList = options.only && from === "sign-in" ? actors.data.filter((actor) => actor.actor_id === options.only) : actors.data;
  const ids = [...new Set([...users.map((user) => user.id), ...actorList.map((actor) => actor.actor_id)])];
  const allocations = new Map<string, Allocation | null>();
  const plans = new Map<string, Plan | null>();
  await Promise.all(
    ids.map(async (id) => {
      const [allocation, plan] = await Promise.all([provider.budgets.getAllocation(id).catch(() => null), provider.plans.getUserPlan(id).catch(() => null)]);
      allocations.set(id, allocation);
      plans.set(id, plan);
    }),
  );
  const joined = joinUserRows({ listsUsers, users, actors: actorList, allocationFor: (id) => allocations.get(id) ?? null, planFor: (id) => plans.get(id) ?? null, ...(from === "sign-in" ? { withoutAccount: "not provisioned" } : {}) });
  // Sign-in has already searched by name and email. An id, or a list read from anywhere else, is matched here.
  const byId = search && from === "sign-in" ? joined.unlinked.filter((row) => row.id === search) : [];
  const people = search && from !== "sign-in" ? joined.people.filter((row) => matchesUser(row, search)) : [...joined.people, ...byId];
  const providerSource: DataSource = provider.id === "mock" ? "mock" : "live";
  return {
    people,
    unlinked: joined.unlinked,
    from,
    sources: [
      { name: from === "sign-in" ? "identity.keycloak" : "identity.listUsers", source: from === "sign-in" || from === "not_allowed" || from === "unavailable" ? "live" : providerSource },
      { name: "listActors", source: actors.source },
      { name: "budgets.getAllocation", source: providerSource },
      { name: "plans.getUserPlan", source: "mock" },
    ],
  };
}

/**
 * The engine's accounts with their people's names from sign-in, for the phones' list: a phone reads `name` where
 * it has one. A search goes to sign-in for names and emails, and matches an account's label and id here. Where
 * sign-in can't be read, accounts are matched as the engine has them.
 */
export async function namedActors(actors: ReadonlyArray<KnownActor>, query: string): Promise<KnownActor[]> {
  const needle = query.trim().toLowerCase();
  const directory = await peopleDirectory();
  const people = directory ? await directory.list({ ...(needle ? { search: needle } : {}), max: USERS_SHOWN }).catch((cause: unknown) => (cause instanceof DirectoryRefused ? null : Promise.reject(cause))) : null;
  const named = new Map((people ?? []).map((person) => [person.id, person.name]));
  const own = (actor: KnownActor): boolean => [actor.name, actor.label, actor.actor_id].some((value) => value?.toLowerCase().includes(needle));
  return actors.filter((actor) => !needle || named.has(actor.actor_id) || own(actor)).map((actor) => ({ ...actor, name: named.get(actor.actor_id) ?? actor.name }));
}
