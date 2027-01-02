import "server-only";

import { DirectoryRefused, isMadeWorkspace, isSharedAccount, type Allocation, type DataSource, type KnownActor, type OperatorClient, type PeopleDirectory, type Person, type Plan, type ProviderUser } from "@livepeer/api-client";

import { peopleDirectory } from "../auth/people";
import type { PeopleNames } from "@livepeer/console";

import { joinUserRows, matchesUser, type JoinedUsers } from "./user-rows";

/** How many people one page of the list shows. */
export const USERS_SHOWN = 200;

const asUser = (person: Person): ProviderUser => ({ id: person.id, name: person.name, email: person.email, role: "user", status: "active", created_at: person.joined_at ?? "" });

/** How many accounts found by id have their names looked up one at a time. */
const NAMED_ONE_BY_ONE = 20;

/** Whose names and emails there are to show, and from where. */
async function names(client: OperatorClient, directory: PeopleDirectory | null, search: string, only: string | undefined): Promise<{ users: ProviderUser[]; listsUsers: boolean; from: PeopleNames }> {
  const { provider } = client;
  if (provider.features.users) return { users: await provider.identity.listUsers(), listsUsers: true, from: "provider" };
  if (!directory) return { users: [], listsUsers: false, from: "none" };
  try {
    if (only) return { users: [await directory.get(only)].filter((entry): entry is Person => entry !== null).map(asUser), listsUsers: true, from: "sign-in" };
    // Sign-in searches names and emails and not ids, so what was typed is also tried as one person's id.
    const [found, byId] = await Promise.all([directory.list({ ...(search ? { search } : {}), max: USERS_SHOWN }), search && !/\s/.test(search) ? directory.get(search) : null]);
    return { users: [...found, ...(byId && !found.some((person) => person.id === byId.id) ? [byId] : [])].map(asUser), listsUsers: true, from: "sign-in" };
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
export async function userRows(client: OperatorClient, options: { search?: string; only?: string } = {}, directory?: PeopleDirectory | null): Promise<JoinedUsers & { sources: Array<{ name: string; source: DataSource }>; from: PeopleNames; complete: boolean }> {
  const { provider } = client;
  const search = options.search?.trim() ?? "";
  const [actors, named] = await Promise.all([client.listActors(), names(client, directory === undefined ? await peopleDirectory() : directory, search, options.only)]);
  const { users, listsUsers, from } = named;
  // A shared key's account is nobody's, and is on the API page. One that people made together is on Workspaces.
  const accounts = actors.data.filter(({ actor_id: id }) => !isSharedAccount(id) && !isMadeWorkspace(id));
  const actorList = options.only && from === "sign-in" ? accounts.filter((actor) => actor.actor_id === options.only) : accounts;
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
  // Sign-in has already searched its people. An engine account nobody signs in to is found by its id, and a list
  // read from anywhere else is matched here.
  const byId = search && from === "sign-in" ? joined.unlinked.filter((row) => row.id === search) : [];
  const people = search && from !== "sign-in" ? joined.people.filter((row) => matchesUser(row, search)) : [...joined.people, ...byId];
  const providerSource: DataSource = provider.id === "mock" ? "mock" : "live";
  return {
    people,
    unlinked: joined.unlinked,
    from,
    // Past a full page, an account not among the people shown may be someone further down, so nobody can say which are unlinked.
    complete: !(from === "sign-in" && !options.only && users.length >= USERS_SHOWN),
    sources: [
      { name: from === "sign-in" ? "identity.keycloak" : "identity.listUsers", source: from === "sign-in" || from === "not_allowed" || from === "unavailable" ? "live" : providerSource },
      { name: "listActors", source: actors.source },
      { name: "budgets.getAllocation", source: providerSource },
      { name: "plans.getUserPlan", source: "mock" },
    ],
  };
}

/** How many people's names are looked up for a list of keys. */
const KEYS_NAMED = 100;

/**
 * The names behind some people's ids, for a list that has only ids: from the payment provider when it keeps
 * people, or else from sign-in, one read a person. Whoever isn't found, or can't be read, is left out.
 */
export async function namesOf(client: OperatorClient, ids: ReadonlyArray<string>, directory?: PeopleDirectory | null): Promise<Map<string, string>> {
  const wanted = [...new Set(ids)].slice(0, KEYS_NAMED);
  if (wanted.length === 0) return new Map();
  if (client.provider.features.users) return new Map((await client.provider.identity.listUsers()).filter((user) => wanted.includes(user.id)).map((user) => [user.id, user.name]));
  const people = directory === undefined ? await peopleDirectory() : directory;
  if (!people) return new Map();
  const found = await Promise.all(wanted.map((id) => people.get(id).catch((cause: unknown) => (cause instanceof DirectoryRefused ? null : Promise.reject(cause)))));
  return new Map(found.filter((person): person is Person => person !== null && person.name !== "").map((person) => [person.id, person.name]));
}

/**
 * The engine's accounts with their people's names from sign-in, for the phones' list: a phone reads `name` where
 * it has one. A search goes to sign-in for names and emails, and matches an account's label and id here. Where
 * sign-in can't be read, accounts are matched as the engine has them. A shared key's account and a workspace's are no person's and are left out.
 */
export async function namedActors(actors: ReadonlyArray<KnownActor>, query: string, directory?: PeopleDirectory | null): Promise<KnownActor[]> {
  const accounts = actors.filter(({ actor_id: id }) => !isSharedAccount(id) && !isMadeWorkspace(id));
  const needle = query.trim().slice(0, 100).toLowerCase();
  const people = directory === undefined ? await peopleDirectory() : directory;
  const orNone = <T>(work: Promise<T>): Promise<T | null> => work.catch((cause: unknown) => (cause instanceof DirectoryRefused ? null : Promise.reject(cause)));
  const found = people ? await orNone(people.list({ ...(needle ? { search: needle } : {}), max: USERS_SHOWN })) : null;
  const named = new Map((found ?? []).map((person) => [person.id, person.name]));
  const own = (actor: KnownActor): boolean => [actor.name, actor.label, actor.actor_id].some((value) => value?.toLowerCase().includes(needle));
  const matched = accounts.filter((actor) => !needle || named.has(actor.actor_id) || own(actor));
  // An account found by its id wasn't in what sign-in found by name, so a few such are asked about by id.
  const unnamed = people && found && needle ? matched.filter((actor) => !named.has(actor.actor_id)).slice(0, NAMED_ONE_BY_ONE) : [];
  for (const person of await Promise.all(unnamed.map((actor) => orNone((people as PeopleDirectory).get(actor.actor_id))))) if (person) named.set(person.id, person.name);
  return matched.map((actor) => ({ ...actor, name: named.get(actor.actor_id) ?? actor.name }));
}
