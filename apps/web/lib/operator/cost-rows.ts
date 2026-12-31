import "server-only";

import { ACCOUNT_COSTS_MAX, costsByAccount, costsByApp, costsByCustomer, stepsOf, type CostRow, type CostsMarkup, type MoneyRange, type OperatorClient } from "@livepeer/api-client";
import { adminOpenToAll, modeOf } from "@livepeer/config";
import { label, type CostsBy } from "@livepeer/console";

import { instance } from "../instance";
import { operators } from "../operators";
import { pricing } from "./client";
import { costAccounts } from "./cost-accounts";
import { actorNames } from "./names";
import { knowsSales } from "./sales";
import { namesOf } from "./users";

/** How many days back a range goes: to where the first step of Home's chart begins, so that the two agree. */
export function daysOf(range: MoneyRange, zone: string | undefined, now = new Date()): number {
  return (now.getTime() - (stepsOf(range, zone, now)[0] as Date).getTime()) / 86_400_000;
}

/** What the page needs to say beside an app's customers. */
export interface AppCustomers {
  rows: CostRow[];
  /** Jobs whose cost isn't final, and so in none of the rows. */
  pending: number;
  /** When customers were first counted. Null before any job was. */
  since: string | null;
  /** Whether there is a shared key that has named nobody, so is worth telling how. */
  unnamed: boolean;
}

/** What each customer cost that an app named over a shared key. */
export async function appCustomers(client: OperatorClient, days: number, now = new Date()): Promise<AppCustomers> {
  const [keys, costs] = await Promise.all([client.listSharedApiKeys(), client.getCustomerCosts({ from: new Date(now.getTime() - days * 86_400_000), until: now })]);
  const { customers, since } = costs.data;
  const named = customers.filter(({ customer }) => customer !== null);
  const naming = new Set(named.map(({ account_id: id }) => id));
  return {
    rows: costsByCustomer(customers, Object.fromEntries((keys.data ?? []).map((key) => [key.account_id, key.label]))),
    pending: customers.reduce((sum, { account_id: id, pending }) => sum + (naming.has(id) ? pending : 0), 0),
    since,
    unnamed: (keys.data ?? []).length > 0 && named.length === 0 && (since === null || customers.length > 0),
  };
}

/** Which views of Costs this instance has, the one asked for or else the first, and what its lines are worked out with. */
export async function costsView(client: OperatorClient, asked: string | string[] | undefined) {
  const config = await instance();
  // Without sign-up here, whoever has an account is on the team, and a backend makes the customers.
  const teamOnly = adminOpenToAll(config);
  const team = teamOnly ? null : (await operators().operators()).map((operator) => operator.user_id);
  const kept = client.provider.features.customers;
  // An owner who sells nothing may have a product that runs jobs for people, and is shown them once it does.
  // A shared key is for an app, which may have customers of its own.
  const customers = (modeOf(config) === "merchant" ? !teamOnly || kept : kept && (await client.provider.customers.list()).length > 0) || ((await client.listSharedApiKeys()).data ?? []).length > 0;
  const offered: CostsBy[] = ["model", ...(customers ? ["customer" as const] : []), "team"];
  const by = offered.find((view) => view === asked) ?? "model";
  const markup = knowsSales(config, client.provider) ? await pricing() : null;
  // What the team runs is paid for and sold to nobody, so it has a cost and no revenue.
  return { by, offered, team, markup, rowsMarkup: by === "team" ? null : markup };
}

/** Costs by model, named as people say them. */
export const modelRows = ({ all, sold }: Awaited<ReturnType<OperatorClient["getSales"]>>["data"], markup: CostsMarkup | null): CostRow[] => costsByApp(all, markup, sold).map((row) => ({ ...row, name: label(row.id) }));

/** Costs by account, and by customer an app's own too. Each account is a read of its own, so only the `most` used most recently are read. */
export async function accountRows(client: OperatorClient, { by, days, team, markup, most = ACCOUNT_COSTS_MAX }: { by: "customer" | "team"; days: number; team: string[] | null; markup: CostsMarkup | null; most?: number }) {
  const [actors, customers, named] = await Promise.all([
    client.listActors(),
    client.provider.features.customers ? client.provider.customers.list() : [],
    by === "customer" ? appCustomers(client, days) : null,
  ]);
  const accounts = costAccounts(by, actors.data, customers, team);
  const read = accounts.slice(0, most).map(({ id }) => id);
  const costs: Awaited<ReturnType<OperatorClient["getAccountCosts"]>>["data"] = {};
  const [known, signedIn] = await Promise.all([
    actorNames(client, actors.data),
    namesOf(client, read),
    (async () => {
      for (let at = 0; at < read.length; at += ACCOUNT_COSTS_MAX) Object.assign(costs, (await client.getAccountCosts(read.slice(at, at + ACCOUNT_COSTS_MAX), days)).data);
    })(),
  ]);
  const accountsRead = read.map((id) => ({ id, name: signedIn.get(id) ?? known[id] ?? id }));
  const rows = [...costsByAccount(accountsRead, costs, markup), ...(named?.rows ?? [])].sort((a, b) => b.spent - a.spent || b.jobs - a.jobs);
  return { rows, apps: named, unread: accountsRead.filter(({ id }) => !costs[id]), accounts: accounts.length, read: read.length };
}
