import "server-only";

import { ACCOUNT_COSTS_MAX, costsByAccount, costsByApp, stepsOf, type CostRow, type CostsMarkup, type MoneyRange, type OperatorClient } from "@livepeer/api-client";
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

/** Which views of Costs this instance has, the one asked for or else the first, and what its lines are worked out with. */
export async function costsView(client: OperatorClient, asked: string | string[] | undefined) {
  const config = await instance();
  // Without sign-up here, whoever has an account is on the team, and a backend makes the customers.
  const teamOnly = adminOpenToAll(config);
  const team = teamOnly ? null : (await operators().operators()).map((operator) => operator.user_id);
  const kept = client.provider.features.customers;
  // An owner who sells nothing may have a product that runs jobs for people, and is shown them once it does.
  const customers = modeOf(config) === "merchant" ? !teamOnly || kept : kept && (await client.provider.customers.list()).length > 0;
  const offered: CostsBy[] = ["model", ...(customers ? ["customer" as const] : []), "team"];
  const by = offered.find((view) => view === asked) ?? "model";
  const markup = knowsSales(config, client.provider) ? await pricing() : null;
  // What the team runs is paid for and sold to nobody, so it has a cost and no revenue.
  return { by, offered, team, markup, rowsMarkup: by === "team" ? null : markup };
}

/** Costs by model, named as people say them. */
export const modelRows = ({ all, sold }: Awaited<ReturnType<OperatorClient["getSales"]>>["data"], markup: CostsMarkup | null): CostRow[] => costsByApp(all, markup, sold).map((row) => ({ ...row, name: label(row.id) }));

/** Costs by account. Each account is a read of its own, so only the `most` used most recently are read. */
export async function accountRows(client: OperatorClient, { by, days, team, markup, most = ACCOUNT_COSTS_MAX }: { by: "customer" | "team"; days: number; team: string[] | null; markup: CostsMarkup | null; most?: number }) {
  const [actors, customers] = await Promise.all([client.listActors(), client.provider.features.customers ? client.provider.customers.list() : []]);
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
  const named = read.map((id) => ({ id, name: signedIn.get(id) ?? known[id] ?? id }));
  return { rows: costsByAccount(named, costs, markup), unread: named.filter(({ id }) => !costs[id]), accounts: accounts.length, read: read.length };
}
