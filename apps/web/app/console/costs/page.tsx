import { costFigures, type CostRow, type CostsMarkup, type MoneyRange, type OperatorClient } from "@livepeer/api-client";
import { ConsolePage, CostsTable, NameYourCustomers, CostsTableLoading, CostsView, rangeOf, RangeSwitch, type CostsBy } from "@livepeer/console";
import { UsageSettings } from "@livepeer/user-app";
import type { Metadata } from "next";
import { Suspense } from "react";

import { ConsoleLink } from "@/components/console";
import { ReaderZone } from "@/components/reader-zone";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { api } from "@/lib/api";
import { operatorApi } from "@/lib/operator/client";
import { accountRows, costsView, daysOf, modelRows } from "@/lib/operator/cost-rows";
import { customerJobsHref } from "@/lib/operator/list-href";
import { adminViewer } from "@/lib/operator/standing";
import { readerZone } from "@/lib/reader-zone";

export const metadata: Metadata = { title: "Costs" };

const customerAt = (id: string) => `${ADMIN_PATHS.customers}/${encodeURIComponent(id)}`;
const hrefOf = (by: CostsBy, range: MoneyRange) => `${ADMIN_PATHS.costs}?by=${by}&range=${range}`;
const downloadOf = (by: CostsBy, range: MoneyRange) => `${ADMIN_PATHS.costs}/download?by=${by}&range=${range}`;
const jobsOf = (id: string) => `${ADMIN_PATHS.jobs}?q=${encodeURIComponent(id)}`;
/** An account's own page, or the jobs of an app's customer. What it named nobody for has nowhere to go. */
const customerOf = ({ id, through }: CostRow) => (through ? through.customer && customerJobsHref(through.account, through.customer) : customerAt(id));
/** The most of an app's customers the page lists. */
const LISTED = 200;

/** Costs by account. Each account is a read of its own, so the rest of the page doesn't wait for them. */
async function AccountCosts({ client, by, days, zone, team, markup }: { days: number; zone: string | undefined; client: OperatorClient; by: "customer" | "team"; team: string[] | null; markup: CostsMarkup | null }) {
  const { rows, apps, unread, accounts, read } = await accountRows(client, { by, days, team, markup });
  const listed = rows.slice(0, Math.max(LISTED, read));
  const counted = apps?.since && apps.rows.length > 0 && Date.now() - Date.parse(apps.since) < days * 86_400_000 ? apps.since : null;
  const note = [
    listed.length < rows.length ? `These are the ${listed.length} that cost the most, of ${rows.length}. Download has all of them.` : "",
    counted ? `Customers with a shared key have been counted since ${new Date(counted).toLocaleDateString("en-US", { day: "numeric", month: "long", timeZone: zone })}.` : "",
    apps && apps.pending > 0 ? `${apps.pending} of their jobs ${apps.pending === 1 ? "has" : "have"} no final cost yet, so ${apps.pending === 1 ? "isn't" : "aren't"} in this.` : "",
    accounts > read ? `These are the ${read} accounts used most recently, of ${accounts}. Download has all of them.` : "",
    unread.length > 0 ? `The costs of ${unread.length} ${unread.length === 1 ? "account" : "accounts"} couldn't be read.` : "",
  ].filter(Boolean).join(" ");
  if (rows.length === 0 && apps?.unnamed) return <NameYourCustomers />;
  return <CostsTable by={by} rows={listed} selling={markup !== null} hrefOf={by === "customer" ? customerOf : ({ id }) => jobsOf(id)} note={note || undefined} Link={ConsoleLink} />;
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
  const [client, zone] = await Promise.all([operatorApi(), readerZone()]);
  const days = daysOf(range, zone);
  const [sales, { by, offered, team, markup, rowsMarkup }] = await Promise.all([client.getSales(days), costsView(client, asked)]);
  const { all, sold, own, unread } = sales.data;
  const teamHref = `${ADMIN_PATHS.costs}?by=team`;
  return (
    <>
      <ReaderZone counted={zone} />
      <CostsView
        summary={all}
        totals={costFigures(all.by_app, markup, sold.by_app)}
        own={markup ? { spent: costFigures(own.by_app, null).spent, href: teamHref, unread } : null}
        ranges={<RangeSwitch value={range} hrefOf={(to) => hrefOf(by, to)} Link={ConsoleLink} />}
        download={downloadOf(by, range)}
        by={by}
        views={offered.map((view) => ({ by: view, href: hrefOf(view, range) }))}
        Link={ConsoleLink}
        sources={[
          { name: "getSales", source: sales.source },
          ...(by === "model" ? [] : [{ name: "getAccountCosts", source: sales.source }, ...(by === "customer" ? [{ name: "getCustomerCosts", source: sales.source }] : [])]),
          ...(markup ? [{ name: "retail (markup rule)", source: "mock" as const }] : []),
        ]}
      >
        {by === "model" ? (
          <CostsTable by={by} rows={modelRows(sales.data, markup)} selling={markup !== null} hrefOf={({ id }) => jobsOf(id)} Link={ConsoleLink} />
        ) : (
          <Suspense key={`${by} ${range}`} fallback={<CostsTableLoading by={by} />}>
            <AccountCosts client={client} by={by} days={days} zone={zone} team={team} markup={rowsMarkup} />
          </Suspense>
        )}
      </CostsView>
    </>
  );
}
