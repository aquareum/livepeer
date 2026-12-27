import { DirectoryRefused, type KnownActor, type OperatorClient, type PeopleDirectory, type Person } from "@livepeer/api-client";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../auth/people", () => ({ peopleDirectory: async () => null }));

import { USERS_SHOWN, namedActors, namesOf, userRows } from "./users";

const person = (id: string, name: string, email: string): Person => ({ id, name, email, joined_at: null });
const account = (id: string, label = ""): KnownActor => ({ tenant_id: "t", actor_id: id, label, name: null, allocation: null, first_seen_at: null, last_seen_at: null, allotted: true });
const ADA = person("id-ada", "Ada Lovelace", "ada@example.com");
const GRACE = person("id-grace", "Grace Hopper", "grace@gmail.com");
const ACTORS = [account("id-ada"), account("id-grace"), account("render-bot", "Render bot")];

/** Sign-in with two people, searched by any part of a name or email as Keycloak is asked to, and never by id. */
function signIn(people: Person[] = [ADA, GRACE]): PeopleDirectory & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    async list({ search, max }) {
      asked.push(`list ${search ?? ""}`);
      return people.filter((entry) => !search || `${entry.name} ${entry.email}`.toLowerCase().includes(search.toLowerCase())).slice(0, max);
    },
    async get(id) {
      asked.push(`get ${id}`);
      return people.find((entry) => entry.id === id) ?? null;
    },
    signInMethods: async () => [],
  };
}
const refusing = (reason: "not_allowed" | "unavailable"): PeopleDirectory => ({
  list: async () => Promise.reject(new DirectoryRefused(reason, "no")),
  get: async () => Promise.reject(new DirectoryRefused(reason, "no")),
  signInMethods: async () => Promise.reject(new DirectoryRefused(reason, "no")),
});
/** An operator client over a provider that keeps no people, as Clearinghouse Batteries doesn't. */
const client = (actors: KnownActor[] = ACTORS) =>
  ({
    listActors: async () => ({ data: actors, source: "live" }),
    provider: { id: "batteries", features: { users: false }, budgets: { getAllocation: async () => null }, plans: { getUserPlan: async () => null } },
  }) as unknown as OperatorClient;
const shown = (rows: Array<{ id: string; name: string; email: string | null }>) => rows.map((row) => `${row.name} <${row.email ?? ""}>`);

describe("the console's users, with names from sign-in", () => {
  it("lists people by name and email, and keeps accounts nobody signs in to apart", async () => {
    const rows = await userRows(client(), {}, signIn());
    expect(shown(rows.people)).toEqual(["Ada Lovelace <ada@example.com>", "Grace Hopper <grace@gmail.com>"]);
    expect(rows.unlinked.map((row) => row.id)).toEqual(["render-bot"]);
    expect(rows).toMatchObject({ from: "sign-in", complete: true });
  });

  it("finds someone by part of their name or email, or by their id, with their name", async () => {
    expect(shown((await userRows(client(), { search: "gmail" }, signIn())).people)).toEqual(["Grace Hopper <grace@gmail.com>"]);
    expect(shown((await userRows(client(), { search: " id-ada " }, signIn())).people)).toEqual(["Ada Lovelace <ada@example.com>"]);
    // Found by name and by id at once, they are listed once.
    expect((await userRows(client(), { search: "id-ada" }, signIn([{ ...ADA, name: "id-ada" }]))).people).toHaveLength(1);
    expect((await userRows(client(), { search: "nobody" }, signIn())).people).toEqual([]);
  });

  it("finds an account nobody signs in to by its exact id", async () => {
    expect(shown((await userRows(client(), { search: "render-bot" }, signIn())).people)).toEqual(["Render bot <>"]);
    expect((await userRows(client(), { search: "render" }, signIn())).people).toEqual([]);
  });

  it("reads one person for their page, whether or not they sign in", async () => {
    const directory = signIn();
    const one = await userRows(client(), { only: "id-grace" }, directory);
    expect(shown(one.people)).toEqual(["Grace Hopper <grace@gmail.com>"]);
    expect(directory.asked).toEqual(["get id-grace"]);
    const bot = await userRows(client(), { only: "render-bot" }, signIn());
    expect([...bot.people, ...bot.unlinked].map((row) => row.name)).toEqual(["Render bot"]);
  });

  it("shows someone who has signed up and has no engine account yet", async () => {
    const rows = await userRows(client([]), {}, signIn([ADA]));
    expect(rows.people).toMatchObject([{ id: "id-ada", status: "not provisioned", budget: null }]);
  });

  it("lists accounts by id when sign-in can't be read, says why, and still searches them", async () => {
    for (const reason of ["not_allowed", "unavailable"] as const) {
      const rows = await userRows(client(), {}, refusing(reason));
      expect(rows.from).toBe(reason);
      expect(rows.people.map((row) => row.name)).toEqual(["id-ada", "id-grace", "Render bot"]);
    }
    expect((await userRows(client(), { search: "GRACE" }, refusing("not_allowed"))).people.map((row) => row.id)).toEqual(["id-grace"]);
    expect((await userRows(client(), {}, null)).from).toBe("none");
  });

  it("doesn't call anyone unlinked when the page of people is full", async () => {
    const many = Array.from({ length: USERS_SHOWN + 5 }, (_, index) => person(`id-${index}`, `Person ${index}`, `p${index}@example.com`));
    const rows = await userRows(client(many.map((entry) => account(entry.id))), {}, signIn(many));
    expect(rows.people).toHaveLength(USERS_SHOWN);
    expect(rows.complete).toBe(false);
  });
});

describe("the names behind a list of ids", () => {
  const client = (users: boolean) => ({ provider: { features: { users }, identity: { listUsers: async () => [{ id: "usr_demo_adam", name: "Adam Soffer" }, { id: "usr_demo_sam", name: "Sam Whitfield" }] } } }) as unknown as OperatorClient;

  it("reads each person once from sign-in, and leaves out whoever it doesn't know", async () => {
    const directory = signIn();
    expect([...(await namesOf(client(false), ["id-ada", "id-ada", "id-gone", "id-grace"], directory))]).toEqual([["id-ada", "Ada Lovelace"], ["id-grace", "Grace Hopper"]]);
    expect(directory.asked).toEqual(["get id-ada", "get id-gone", "get id-grace"]);
  });

  it("uses the provider's people where it keeps them, and asks nobody for an empty list", async () => {
    const directory = signIn();
    expect([...(await namesOf(client(true), ["usr_demo_sam"], directory))]).toEqual([["usr_demo_sam", "Sam Whitfield"]]);
    expect(await namesOf(client(false), [], directory)).toEqual(new Map());
    expect(directory.asked).toEqual([]);
  });

  it("names nobody when sign-in can't be read, or isn't one this app can ask", async () => {
    expect(await namesOf(client(false), ["id-ada"], refusing("not_allowed"))).toEqual(new Map());
    expect(await namesOf(client(false), ["id-ada"], null)).toEqual(new Map());
  });
});

describe("the phones' accounts, with names from sign-in", () => {
  it("names each account's person, and leaves the rest as the engine has them", async () => {
    expect((await namedActors(ACTORS, "", signIn())).map((actor) => actor.name)).toEqual(["Ada Lovelace", "Grace Hopper", null]);
  });

  it("finds accounts by a person's name or email, by a label and by an id, each with its name", async () => {
    const names = async (query: string) => (await namedActors(ACTORS, query, signIn())).map((actor) => actor.name ?? actor.label);
    expect(await names("hopper")).toEqual(["Grace Hopper"]);
    expect(await names("GMAIL")).toEqual(["Grace Hopper"]);
    expect(await names("render")).toEqual(["Render bot"]);
    expect(await names("id-ada")).toEqual(["Ada Lovelace"]);
    expect(await names("nobody")).toEqual([]);
  });

  it("matches accounts as the engine has them when sign-in can't be read or isn't there", async () => {
    for (const directory of [refusing("not_allowed"), null]) {
      expect((await namedActors(ACTORS, "", directory)).map((actor) => actor.name)).toEqual([null, null, null]);
      expect((await namedActors(ACTORS, "grace", directory)).map((actor) => actor.actor_id)).toEqual(["id-grace"]);
    }
  });
});
