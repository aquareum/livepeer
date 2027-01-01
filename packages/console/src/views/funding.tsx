"use client";

import { leftInEth, type CreditCover, type DataSource, type Grant, type NewAccounts, type SpendStanding } from "@livepeer/api-client";
import { answered, Badge, Button, Field, Input, Sheet, useOperationRefs } from "@livepeer/ui";
import { Plus, Users } from "lucide-react";
import { useId, useState, type FormEvent, type ReactNode } from "react";

import { AddByCard, type FundingByCard } from "../components/add-by-card";
import { AddEth, type FundingWallet } from "../components/add-eth";
import { UNCONFIRMED_ADDITION, type AddMoneyResult } from "../components/add-money";
import { CarriesAcross, PAYMENTS_AMOUNT, PAYMENTS_SURFACE } from "../components/carries-across";
import { EthMark } from "../components/eth-mark";
import { usd } from "../components/format";
import { NoClearinghouse, OwnClearinghouse, type OwnClearinghouseProps } from "../components/own-clearinghouse";
import { ConsolePage, GapNote, Panel } from "../components/parts";
import { SettingRow } from "../components/setting-row";
import { SpendBadge, spendNeeds } from "../components/spend-state";
import { Table } from "../components/table";
import { BalanceNow } from "../shell/balance";
import { useOperatorCan } from "../shell/role";

export interface FundingViewProps {
  grants: Grant[];
  /** What is left to spend. Null when the funding couldn't be read. */
  standing: SpendStanding | null;
  /** Whether customers pay the instance, which is money apart from this. */
  selling: boolean;
  /** How what is left compares with the credit customers hold. Null where credits aren't sold, or it couldn't be read. */
  cover: CreditCover | null;
  /** Set when the grants couldn't be read, with the reason to show. */
  unavailable: string | null;
  create: (input: { label: string; amountUsd: number }) => Promise<Grant>;
  fund: (id: string, amountUsd: number, operationRef: string) => Promise<AddMoneyResult<Grant>>;
  /** Whether the payment provider lets this instance make a grant. With Clearinghouse Batteries an instance has one. */
  canCreate: boolean;
  /** Whether this instance holds what it takes to add funding to a grant. */
  canFund: boolean;
  /** The grant new accounts start from and what each one gets, or null while nothing is chosen. */
  newAccounts: NewAccounts | null;
  /** Null where the only person there is may spend all of it. */
  setNewAccounts: ((input: { grantId: string; allowanceUsd: number }) => Promise<NewAccounts>) | null;
  /** Whether a person who signs in is really given an allowance and a key: not on sample data. */
  newAccountsLive: boolean;
  /** A clearinghouse of the instance's own, on the same server. */
  clearinghouse: OwnClearinghouseProps;
  /** The wallet that pays for jobs. Null on an instance that doesn't know which it is. */
  wallet: FundingWallet | null;
  /** Set where the clearinghouse takes cards, which is then the only way money is added here. */
  card: FundingByCard | null;
  /** Whether setting that up has just finished, and its surface settles into this page. */
  justConnected: boolean;
  sources: ReadonlyArray<{ name: string; source: DataSource }>;
}

/** Under this there is nothing worth selling: the smallest card payment is about this much. */
const LEAST_TO_SELL_USD = 5;

function Detail({ name, children }: { name: string; children: ReactNode }) {
  return <div className="flex gap-1.5"><dt className="text-muted-foreground">{name}</dt><dd className="tabular-nums">{children}</dd></div>;
}

export function FundingView({ grants: initial, standing, selling, cover, unavailable, create, fund, canCreate, canFund, newAccounts, setNewAccounts, newAccountsLive, clearinghouse, wallet, card, justConnected, sources }: FundingViewProps) {
  const can = useOperatorCan();
  const [grants, setGrants] = useState(initial);
  // The page is read again as money is added and spent, and what the server says then is newer than what is here.
  const [read, setRead] = useState(initial);
  if (initial !== read) {
    setRead(initial);
    setGrants(initial);
  }
  const [start, setStart] = useState(newAccounts);
  const ids = useId();
  const refs = useOperationRefs();
  const [sheet, setSheet] = useState<{ mode: "create" } | { mode: "fund"; grant: Grant } | { mode: "start" } | null>(null);
  const [adding, setAdding] = useState(false);
  const [startGrantId, setStartGrantId] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("100");
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setSheet(null);
    setReview(false);
    setError(null);
    setLabel("");
    setAmount("100");
  };

  const total = (what: "funded" | "spent") => grants.reduce((sum, grant) => sum + Number(grant[what].amount), 0);
  const single = grants.length === 1 ? grants[0]! : null;
  // The engine counts a limit and holds no money. Where the wallet is known, money is added to it and the limit follows.
  const has = wallet?.has ?? null;
  const startGrant = start ? grants.find((grant) => grant.id === start.grantId) : undefined;
  const chosen = grants.find((grant) => grant.id === startGrantId);
  const openStart = () => {
    setAmount(startGrant && start ? start.allowance.amount : "2.00");
    setStartGrantId(startGrant?.id ?? grants[0]?.id ?? null);
    setSheet({ mode: "start" });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!sheet) return;
    if (!review) {
      setReview(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (sheet.mode === "start") {
        if (!chosen || !setNewAccounts) return;
        setStart(await answered(setNewAccounts({ grantId: chosen.id, allowanceUsd: Number(amount) })));
      } else if (sheet.mode === "create") {
        const created = await answered(create({ label: label.trim(), amountUsd: Number(amount) }));
        setGrants((current) => [...current, created]);
      } else {
        const what = `${sheet.grant.id} ${Number(amount)}`;
        // The server didn't answer: the same amount tried again carries the same reference, so it is added once.
        const result = await answered(fund(sheet.grant.id, Number(amount), refs.of(what))).catch((): AddMoneyResult<Grant> => ({ ok: false, error: UNCONFIRMED_ADDITION }));
        if (!result.ok) {
          setError(result.error);
          return;
        }
        refs.done(what);
        const funded = result.value;
        setGrants((current) => current.map((grant) => (grant.id === funded.id ? funded : grant)));
      }
      close();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "That didn't go through. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  };

  const newFund = can("manage_grants") && !card && canCreate && !unavailable ? <Button size="sm" variant="ghost" onClick={() => setSheet({ mode: "create" })}>New fund</Button> : null;

  // Nothing pays for jobs yet, so there is no money to show: only how to change that.
  if (clearinghouse.setUp?.unpaid) {
    return (
      <ConsolePage title="Funding" sources={sources}>
        <BalanceNow standing={standing} />
        <NoClearinghouse setUp={clearinghouse.setUp} />
      </ConsolePage>
    );
  }

  const mayManage = can("manage_grants");
  const back = clearinghouse.takingBack;
  const low = standing && !back ? spendNeeds(standing) : null;
  const mayAddEth = mayManage && canFund && grants.length > 0 && !unavailable && !back && wallet?.canAdd === true;
  const mayPay = mayManage && standing !== null && card !== null && card.limits !== null;
  const stopped = standing?.state === "blocked";
  const act = card ? "Add money" : mayAddEth ? "Add ETH" : wallet ? "Add ETH to the wallet that pays" : "Raise the limit, and make sure the wallet that pays has the ETH for it";
  const needs = low && (stopped ? `${act}, and jobs can run again.` : `${act}${wallet || card ? " before it runs out" : ""}, or jobs will stop.`);
  // Customers have paid for the credit they hold, so running short of it comes before running low.
  const uncovered = !cover || back || stopped ? null
    : cover.short_usd > 0 ? `Customers hold ${usd(cover.held_usd)} of credit, and there is ${usd(standing?.left_usd ?? 0)} to pay for it. ${act}, or some of what they paid for won\u2019t run.`
    : cover.free_usd < LEAST_TO_SELL_USD ? `Customers can\u2019t buy more credits, because what is left only covers what they hold. ${act} to sell more.`
    : null;
  // One thing to do next at a time: put money in, then say how much each person gets, then nothing until it runs low.
  const next = unavailable || back ? null : grants.length === 0 || needs || uncovered ? "money" : !startGrant && setNewAccounts ? "budget" : null;
  const raise = !mayManage || back || unavailable || card ? null : single && canFund && !wallet ? () => setSheet({ mode: "fund", grant: single }) : grants.length === 0 && canCreate ? () => setSheet({ mode: "create" }) : null;
  const startsFrom = startGrant && start ? null
    : grants.length === 0 ? "Once there\u2019s money here, choose how much each person can spend."
    : start ? "The fund this came from is gone, so people who join can\u2019t run jobs. Choose the amount again."
    : "People can\u2019t run jobs until you choose how much each one can spend.";

  return (
    <ConsolePage
      title="Funding"
      {...(selling ? { description: "What you pay the network for jobs. What customers pay you doesn\u2019t refill it." } : {})}
      sources={sources}
      note={newAccountsLive ? undefined : "Nobody is given a budget yet: this instance is on sample data. The choice takes effect once it runs on the network with Clearinghouse Batteries."}
    >
      <BalanceNow standing={standing} />
      {justConnected ? <CarriesAcross /> : null}
      {unavailable ? <GapNote>{unavailable}</GapNote> : null}
      {standing ? (
        <section aria-label={selling ? "Left to pay the network" : "Left to spend"} style={justConnected ? PAYMENTS_SURFACE : undefined} className="mb-4 rounded-card border border-hairline bg-card p-5">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
            <div className="min-w-0">
              <p className="flex min-h-5 flex-wrap items-center gap-2 text-[13px] text-muted-foreground">{selling ? "Left to pay the network" : "Left to spend"}{standing.state === "active" || standing.funded_usd === 0 ? null : <SpendBadge state={standing.state} />}</p>
              <p style={justConnected ? PAYMENTS_AMOUNT : undefined} className="mt-1 w-fit text-[36px] font-semibold leading-[44px] tabular-nums tracking-[-0.02em]">{usd(standing.left_usd)}</p>
              {has && !back ? <p className="mt-1 flex items-center gap-[7px] text-[15px] leading-[22px] tabular-nums text-muted-foreground"><EthMark inline className="h-4 w-auto shrink-0" />{leftInEth(standing.left_usd, has)} ETH</p> : null}
            </div>
            {mayAddEth || mayPay ? <Button variant={next === "money" ? "primary" : "outline"} onClick={() => setAdding(true)}><Plus />{mayPay ? "Add money" : "Add ETH"}</Button> : null}
            {raise ? <Button variant={next === "money" ? "primary" : "outline"} onClick={raise}>{grants.length === 0 ? "New fund" : "Raise limit"}</Button> : null}
          </div>
          {standing.funded_usd > 0 ? (
            <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-[13px]">
              <Detail name="Spent">{usd(total("spent"))}</Detail>
              {cover ? <><Detail name="Customers hold">{usd(cover.held_usd)}</Detail><Detail name="Free to sell">{usd(cover.free_usd)}</Detail></> : null}
            </dl>
          ) : null}
          {needs || uncovered ? <p role="status" className="mt-3 text-[13px]">{uncovered ?? needs}</p> : null}
        </section>
      ) : null}
      {wallet && !has && !back ? <GapNote>Arbitrum One didn&rsquo;t answer, so this is what jobs may spend and the wallet may hold less.</GapNote> : null}
      {card && !card.limits && mayManage ? <GapNote>Your clearinghouse&rsquo;s card payments didn&rsquo;t answer, so money can&rsquo;t be added right now. Reload the page to try again.</GapNote> : null}
      {canFund || card || unavailable ? null : <GapNote>Money is added on the server that runs the engine. To add it here instead, set ENGINE_CLEARINGHOUSE_TOKEN there.</GapNote>}

      <div className="mb-6 divide-y divide-hairline rounded-card border border-hairline bg-card empty:hidden">
        {/* With the ETH on its way back there is nothing for a budget to come out of. */}
        {back || unavailable || !setNewAccounts ? null : (
          <SettingRow
            icon={Users}
            title="Starting budget"
            about={startsFrom ?? `Each new person gets this much to spend, once, when they first sign in. You do too.${single || !startGrant ? "" : ` It comes out of ${startGrant.label}.`}`}
            value={startGrant && start ? <span className="tabular-nums">{usd(start.allowance.amount)}</span> : null}
            action={mayManage && grants.length > 0 ? <Button size="sm" variant={next === "budget" ? "primary" : "outline"} onClick={openStart}>{startGrant ? "Change" : "Choose amount"}</Button> : null}
          />
        )}
        <OwnClearinghouse {...clearinghouse} wallet={has} />
      </div>

      {/* One fund is simply the instance's money, which the card at the top already tells. */}
      {grants.length < 2 || back ? null : (
        <Panel title="Funds" description="Money kept apart, such as a fund for each project. Budgets for people come out of a fund." actions={newFund}>
          <Table
            caption="Funds"
            rows={grants}
            rowKey={(grant) => grant.id}
            empty={null}
            columns={[
              { key: "label", header: "Fund", sort: (grant) => grant.label, cell: (grant) => <span className="inline-flex items-center gap-2 font-medium">{grant.label}{start?.grantId === grant.id ? <Badge tone="live" className="shrink-0 whitespace-nowrap">Starting budget</Badge> : null}</span> },
              { key: "left", header: "Left", sort: (grant) => Number(grant.funded.amount) - Number(grant.spent.amount), cell: (grant) => usd(Number(grant.funded.amount) - Number(grant.spent.amount)), mono: true, align: "right" },
              { key: "spent", header: "Spent", sort: (grant) => Number(grant.spent.amount), cell: (grant) => usd(grant.spent.amount), mono: true, align: "right" },
              { key: "allocated", header: "Given to people", sort: (grant) => Number(grant.allocated.amount), cell: (grant) => usd(grant.allocated.amount), mono: true, align: "right", wide: true },
              { key: "free", header: "Free to give", sort: (grant) => Number(grant.funded.amount) - Number(grant.allocated.amount), cell: (grant) => usd(Number(grant.funded.amount) - Number(grant.allocated.amount)), mono: true, align: "right", wide: true },
              ...(mayManage && canFund && !wallet && !card ? [{ key: "act", header: "", align: "right" as const, cell: (grant: Grant) => <Button size="sm" variant="ghost" onClick={() => setSheet({ mode: "fund", grant })}>Raise limit</Button> }] : []),
            ]}
          />
        </Panel>
      )}
      {single && !back && newFund ? <p className="flex flex-wrap items-center gap-x-1 text-[13px] text-muted-foreground">Want to keep some money apart, such as for a project?{newFund}</p> : null}

      {wallet ? <AddEth wallet={wallet} open={adding} close={() => setAdding(false)} /> : null}
      {card && mayManage && standing ? <AddByCard card={card} left={standing.left_usd} open={adding} close={() => setAdding(false)} /> : null}
      <Sheet
        open={sheet !== null}
        onOpenChange={(open) => !open && close()}
        title={review ? "Review" : sheet?.mode === "fund" ? (single ? "Raise the spending limit" : `Raise the limit of ${sheet.grant.label}`) : sheet?.mode === "start" ? "Starting budget" : "New fund"}
        description={sheet?.mode === "start" ? (review ? "From now on, each person gets this much the first time they sign in." : "Each new person gets this much to spend when they first sign in. They get it once, and you can add more for anyone later. Changing it affects only people who haven\u2019t had it yet.") : review ? (sheet?.mode === "fund" ? "Check this before it\u2019s recorded. The limit can\u2019t be lowered again." : "Check this before it's recorded. Funding can't be taken back out.") : sheet?.mode === "fund" ? "How much more this instance may spend. It adds no money: jobs are paid for from the wallet your clearinghouse uses, so add the ETH for it there too." : undefined}
      >
        <form onSubmit={submit} className="flex flex-col gap-3">
          {review ? (
            <dl className="divide-y divide-hairline rounded-card border border-hairline text-[13px]">
              {single && sheet?.mode !== "create" ? null : <div className="flex h-10 items-center justify-between px-3"><dt className="text-muted-foreground">Fund</dt><dd>{sheet?.mode === "create" ? label : sheet?.mode === "fund" ? sheet.grant.label : chosen?.label}</dd></div>}
              <div className="flex h-10 items-center justify-between px-3"><dt className="text-muted-foreground">{sheet?.mode === "fund" ? "Add" : sheet?.mode === "start" ? "Each person" : "Fund with"}</dt><dd className="font-mono">{usd(amount)}</dd></div>
            </dl>
          ) : (
            <>
              {sheet?.mode === "start" && !single ? (
                <fieldset className="flex flex-col gap-1.5">
                  <legend className="mb-1.5 text-caption text-muted-foreground">Fund</legend>
                  {grants.map((grant, index) => (
                    <label key={grant.id} className="flex h-10 cursor-pointer items-center gap-3 rounded-card border border-hairline px-3 text-[13px] has-[:checked]:border-foreground">
                      {/* Named for the grant and described by what it has free, so a screen reader reads more than "on". */}
                      <input type="radio" name="start-grant" value={grant.id} aria-label={grant.label} aria-describedby={`${ids}-free-${index}`} className="accent-foreground" checked={startGrantId === grant.id} onChange={() => setStartGrantId(grant.id)} />
                      <span className="min-w-0 flex-1 truncate">{grant.label}</span>
                      <span id={`${ids}-free-${index}`} className="font-mono text-muted-foreground">{usd(Number(grant.funded.amount) - Number(grant.allocated.amount))} free</span>
                    </label>
                  ))}
                </fieldset>
              ) : null}
              {sheet?.mode === "create" ? <Field label="Name"><Input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Launch credits" required /></Field> : null}
              <Field label={sheet?.mode === "start" ? "Each person (USD)" : "Amount (USD)"}><Input type="number" min={sheet?.mode === "start" ? "0.01" : "1"} step={sheet?.mode === "start" ? "0.01" : "1"} value={amount} onChange={(event) => setAmount(event.target.value)} required className="font-mono" /></Field>
            </>
          )}
          {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
          <div className="flex gap-2">
            {review ? <Button className="flex-1" onClick={() => setReview(false)}>Back</Button> : null}
            <Button type="submit" variant="primary" className="flex-1" disabled={busy || Number(amount) <= 0 || (sheet?.mode === "create" && label.trim() === "") || (sheet?.mode === "start" && !chosen)}>
              {busy ? "Recording…" : review ? "Confirm" : "Review"}
            </Button>
          </div>
        </form>
      </Sheet>
    </ConsolePage>
  );
}
