import { ACCOUNT_COSTS_MAX, costFigures, costsByAccount, costsByApp, stepsOf, type CostsMarkup, type MoneyRange, type OperatorClient } from "@livepeer/api-client";
import { adminOpenToAll, modeOf } from "@livepeer/config";
import { ConsolePage, CostsTable, CostsTableLoading, CostsView, label, rangeOf, RangeSwitch, type CostsBy } from "@livepeer/console";
import { UsageSettings } from "@livepeer/user-app";
import type { Metadata } from "next";
import { Suspense } from "react";

import { ConsoleLink } from "@/components/console";
import { ReaderZone } from "@/components/reader-zone";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { api } from "@/lib/api";
import { instance } from "@/lib/instance";
import { operatorApi, pricing } from "@/lib/operator/client";
import { costAccounts } from "@/lib/operator/cost-accounts";
import { actorNames } from "@/lib/operator/names";
import { knowsSales } from "@/lib/operator/sales";
import { adminViewer } from "@/lib/operator/standing";
import { namesOf } from "@/lib/operator/users";
import { operators } from "@/lib/operators";
import { readerZone } from "@/lib/reader-zone";

export const metadata: Metadata = { title: "Costs" };

/** How many days back a range goes: to where the first step of Home's chart begins, so that the two agree. */
function daysOf(range: MoneyRange, zone: string | undefined): number {
  const now = new Date();
  return (now.getTime() - (stepsOf(range, zone, now)[0] as Date).getTime()) / 86_400_000;
}

const customerAt = (id: string) => `${ADMIN_PATHS.customers}/${encodeURIComponent(id)}`;
const hrefOf = (by: CostsBy, range: MoneyRange) => `${ADMIN_PATHS.costs}?by=${by}&range=${range}`;
const jobsOf = (id: string) => `${ADMIN_PATHS.jobs}?q=${encodeURIComponent(id)}`;

/** Costs by account. Each account is a read of its own, so the rest of the page doesn't wait for them. */
async function AccountCosts({ client, by, days, team, markup }: { days: number; client: OperatorClient; by: "customer" | "team"; team: string[] | null; markup: CostsMarkup | null }) {
  const [actors, customers] = await Promise.all([client.listActors(), client.provider.features.customers ? client.provider.customers.list() : []]);
  const accounts = costAccounts(by, actors.data, customers, team);
  const read = accounts.slice(0, ACCOUNT_COSTS_MAX).map(({ id }) => id);
  const [costs, known, signedIn] = await Promise.all([client.getAccountCosts(read, days), actorNames(client, actors.data), namesOf(client, read)]);
  const unread = read.filter((id) => !costs.data[id]).length;
  const note = [
    accounts.length > read.length ? `These are the ${read.length} accounts used most recently, of ${accounts.length}.` : "",
    unread > 0 ? `The costs of ${unread} ${unread === 1 ? "account" : "accounts"} couldn't be read.` : "",
  ].filter(Boolean).join(" ");
  const rows = costsByAccount(read.map((id) => ({ id, name: signedIn.get(id) ?? known[id] ?? id })), costs.data, markup);
  return <CostsTable by={by} rows={rows} selling={markup !== null} hrefOf={by === "customer" ? customerAt : jobsOf} note={note || undefined} Link={ConsoleLink} />;
}

export default async function CostsPage({ searchParams }: { searchParams: Promise<{ by?: string | string[]; range?: string | string[] }> }) {
  const { by: asked, range: over } = await searchParams;
  const range = rangeOf(over) ?? "month";
  // Someone who doesn't run the instance sees their own.
  if (!(await adminViewer()).role) {
    const usage = await (await api()).getUsage();
    return (
      <ConsolePage title="Costs" description="What you've run, and what it cost." sources={[{ name: "getUsage", source: usage.source }]}>
        <UsageSettings summary={usage.data.summary} entries={usage.data.entries} workspace={null} byMember={null} />
      </ConsolePage>
    );
  }
  const [client, config, zone] = await Promise.all([operatorApi(), instance(), readerZone()]);
  const days = daysOf(range, zone);
  // Without sign-up here, whoever has an account is on the team, and a backend makes the customers.
  const teamOnly = adminOpenToAll(config);
  const team = teamOnly ? null : (await operators().operators()).map((operator) => operator.user_id);
  const kept = client.provider.features.customers;
  // An owner who sells nothing may have a product that runs jobs for people, and is shown them once it does.
  const customers = modeOf(config) === "merchant" ? !teamOnly || kept : kept && (await client.provider.customers.list()).length > 0;
  const offered: CostsBy[] = ["model", ...(customers ? ["customer" as const] : []), "team"];
  const by = offered.find((view) => view === asked) ?? "model";
  const [sales, markup] = await Promise.all([client.getSales(days), knowsSales(config, client.provider) ? pricing() : null]);
  const { all, sold, own, unread } = sales.data;
  // What the team runs is paid for and sold to nobody, so it has a cost and no revenue.
  const rowsMarkup = by === "team" ? null : markup;
  const teamHref = `${ADMIN_PATHS.costs}?by=team`;
  return (
    <>
      <ReaderZone counted={zone} />
      <CostsView
        summary={all}
        totals={costFigures(all.by_app, markup, sold.by_app)}
        own={markup ? { spent: costFigures(own.by_app, null).spent, href: teamHref, unread } : null}
        ranges={<RangeSwitch value={range} hrefOf={(to) => hrefOf(by, to)} Link={ConsoleLink} />}
        by={by}
        views={offered.map((view) => ({ by: view, href: hrefOf(view, range) }))}
        Link={ConsoleLink}
        sources={[
          { name: "getSales", source: sales.source },
          ...(by === "model" ? [] : [{ name: "getAccountCosts", source: sales.source }]),
          ...(markup ? [{ name: "retail (markup rule)", source: "mock" as const }] : []),
        ]}
      >
        {by === "model" ? (
          <CostsTable by={by} rows={costsByApp(all, markup, sold).map((row) => ({ ...row, name: label(row.id) }))} selling={markup !== null} hrefOf={jobsOf} Link={ConsoleLink} />
        ) : (
          <Suspense key={`${by} ${range}`} fallback={<CostsTableLoading by={by} />}>
            <AccountCosts client={client} by={by} days={days} team={team} markup={rowsMarkup} />
          </Suspense>
        )}
      </CostsView>
    </>
  );
}
