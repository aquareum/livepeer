"use client";

import type { DataSource, Grant, NewAccounts, SpendStanding } from "@livepeer/api-client";
import { Badge, Button, Field, Input, Sheet, useOperationRefs } from "@livepeer/ui";
import { Check, Plus } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

import { UNCONFIRMED_ADDITION, type AddMoneyResult } from "../components/add-money";
import { usd } from "../components/format";
import { OwnClearinghouse, type OwnClearinghouseProps } from "../components/own-clearinghouse";
import { ConsolePage, GapNote, Panel, Stat } from "../components/parts";
import { SpendHint, SpendMeter, spendNeeds } from "../components/spend-state";
import { Table } from "../components/table";
import { When } from "../components/when";
import { BalanceNow } from "../shell/balance";
import { useOperatorCan } from "../shell/role";

export interface FundingViewProps {
  grants: Grant[];
  /** What is left to spend. Null when the funding couldn't be read. */
  standing: SpendStanding | null;
  /** Whether customers pay the instance, which is money apart from this. */
  selling: boolean;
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
  setNewAccounts: (input: { grantId: string; allowanceUsd: number }) => Promise<NewAccounts>;
  /** Whether a person who signs in is really given an allowance and a key: not on sample data. */
  newAccountsLive: boolean;
  /** A clearinghouse of the instance's own, on the same server. */
  clearinghouse: OwnClearinghouseProps;
  /** Whether setting that up has just finished. */
  justConnected: boolean;
  sources: ReadonlyArray<{ name: string; source: DataSource }>;
}

export function FundingView({ grants: initial, standing, selling, unavailable, create, fund, canCreate, canFund, newAccounts, setNewAccounts, newAccountsLive, clearinghouse, justConnected, sources }: FundingViewProps) {
  const can = useOperatorCan();
  const [grants, setGrants] = useState(initial);
  const [start, setStart] = useState(newAccounts);
  const ids = useId();
  const refs = useOperationRefs();
  const [sheet, setSheet] = useState<{ mode: "create" } | { mode: "fund"; grant: Grant } | { mode: "start" } | null>(null);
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

  const total = (what: "funded" | "spent" | "allocated") => grants.reduce((sum, grant) => sum + Number(grant[what].amount), 0);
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
        if (!chosen) return;
        setStart(await setNewAccounts({ grantId: chosen.id, allowanceUsd: Number(amount) }));
      } else if (sheet.mode === "create") {
        const created = await create({ label: label.trim(), amountUsd: Number(amount) });
        setGrants((current) => [...current, created]);
      } else {
        const what = `${sheet.grant.id} ${Number(amount)}`;
        // The server didn't answer: the same amount tried again carries the same reference, so it is added once.
        const result = await fund(sheet.grant.id, Number(amount), refs.of(what)).catch((): AddMoneyResult<Grant> => ({ ok: false, error: UNCONFIRMED_ADDITION }));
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

  return (
    <ConsolePage
      title="Funding"
      description={selling ? "The money you have put in to pay the network, and what is left of it. Customers pay you, and what they pay doesn't refill it. Their credit is set aside from it." : "The money you have put in to pay the network, and what is left of it. Budgets for people and customers are set aside from it."}
      sources={sources}
      note={newAccountsLive ? undefined : "New accounts are given nothing yet: this instance is on sample data. The choice takes effect once it runs on the network with Clearinghouse Batteries."}
      actions={can("manage_grants") && canCreate ? <Button size="sm" variant={clearinghouse.setUp ? "outline" : "primary"} disabled={unavailable !== null} onClick={() => setSheet({ mode: "create" })}><Plus />Add a fund</Button> : null}
    >
      <BalanceNow standing={standing} />
      {justConnected ? (
        <p role="status" className="mb-6 flex items-center gap-2.5 rounded-card border border-hairline bg-card px-4 py-3 text-[13px]"><span aria-hidden className="flex size-4 shrink-0 items-center justify-center rounded-full bg-brand-fill text-background"><Check className="size-2.5" strokeWidth={3} /></span>{startGrant ? "Your clearinghouse is connected. This instance can run jobs now." : "Your clearinghouse is connected. Choose what each new person may spend, and jobs can run."}</p>
      ) : null}
      {unavailable ? <GapNote>{unavailable}</GapNote> : null}
      {standing ? (
        <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Stat label={selling ? "Left to pay the network" : "Left to spend"} value={usd(standing.left_usd)} hint={<SpendHint standing={standing} />} meter={<SpendMeter standing={standing} />} />
          <Stat label="Spent" value={usd(total("spent"))} />
          <Stat label="Set aside for people" value={usd(total("allocated"))} about="What has been given out as budgets, spent or not. The rest is free to give." />
        </div>
      ) : null}
      {standing && spendNeeds(standing) ? <p role="status" className="mb-6 rounded-card border border-hairline bg-muted px-4 py-2.5 text-[13px]">{spendNeeds(standing)}</p> : null}
      <OwnClearinghouse {...clearinghouse} />
      <Panel title="New people">
        {/* One row in a card, like the grants under it: what newcomers get, and the button that changes it beside it. */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-card border border-hairline bg-card py-2.5 pl-4 pr-3">
          <p className="min-w-0 max-w-[80ch] text-[13px]">
            {startGrant && start ? (
              <>Each new person starts with <span className="font-mono font-medium">{usd(start.allowance.amount)}</span> from {startGrant.label}.</>
            ) : start ? (
              "The fund new people started from is no longer on the engine, so nobody new can run anything. Choose another."
            ) : canCreate && grants.length === 0 ? (
              "No fund is chosen, so nobody new can run anything. Add a fund first."
            ) : (
              "No fund is chosen, so nobody new can run anything."
            )}
          </p>
          {can("manage_grants") && grants.length > 0 ? <Button size="sm" variant={justConnected && !startGrant ? "primary" : undefined} className="shrink-0" onClick={openStart}>{startGrant ? "Change" : "Choose a fund"}</Button> : null}
        </div>
      </Panel>
      <Panel title={canCreate ? "Funds" : "Fund"}>
        {canFund || unavailable ? null : <GapNote>Funding is added on the host that runs the engine, which is also where the money itself is paid in. To add it from here, as an owner, set ENGINE_CLEARINGHOUSE_TOKEN to a clearinghouse admin key.</GapNote>}
        <Table
          caption="Funds"
          rows={grants}
          rowKey={(grant) => grant.id}
          empty={unavailable ? "Funds can't be listed until the reader token is fixed." : canCreate ? "No funds yet. Add one so jobs can run." : "The engine has no fund for this instance yet."}
          columns={[
            { key: "label", header: "Fund", cell: (grant) => <span className="inline-flex items-center gap-2 font-medium">{grant.label}{start?.grantId === grant.id ? <Badge tone="live" className="shrink-0 whitespace-nowrap">New people</Badge> : null}</span> },
            { key: "funded", header: "Funded", cell: (grant) => usd(grant.funded.amount), mono: true, align: "right" },
            { key: "allocated", header: "Set aside", cell: (grant) => usd(grant.allocated.amount), mono: true, align: "right" },
            { key: "spent", header: "Spent", cell: (grant) => usd(grant.spent.amount), mono: true, align: "right" },
            { key: "free", header: "Free", cell: (grant) => usd(Number(grant.funded.amount) - Number(grant.allocated.amount)), mono: true, align: "right", wide: true },
            { key: "created", header: "Created", cell: (grant) => (grant.created_at ? <When at={grant.created_at} /> : "—"), mono: true, align: "right", wide: true },
            ...(can("manage_grants") && canFund ? [{ key: "act", header: "", align: "right" as const, cell: (grant: Grant) => <Button size="sm" variant="ghost" onClick={() => setSheet({ mode: "fund", grant })}>Add funding</Button> }] : []),
          ]}
        />
      </Panel>

      <Sheet
        open={sheet !== null}
        onOpenChange={(open) => !open && close()}
        title={review ? "Review" : sheet?.mode === "fund" ? `Add funding to ${sheet.grant.label}` : sheet?.mode === "start" ? "What new people start with" : "New fund"}
        description={sheet?.mode === "start" ? (review ? "From now on, each person who signs in for the first time takes this much from the fund." : "What each person gets the first time they sign in. People who already have an account keep what they have.") : review ? "Check this before it's recorded. Funding can't be taken back out." : undefined}
      >
        <form onSubmit={submit} className="flex flex-col gap-3">
          {review ? (
            <dl className="divide-y divide-hairline rounded-card border border-hairline text-[13px]">
              <div className="flex h-10 items-center justify-between px-3"><dt className="text-muted-foreground">Fund</dt><dd>{sheet?.mode === "create" ? label : sheet?.mode === "fund" ? sheet.grant.label : chosen?.label}</dd></div>
              <div className="flex h-10 items-center justify-between px-3"><dt className="text-muted-foreground">{sheet?.mode === "fund" ? "Add" : sheet?.mode === "start" ? "Each new person" : "Fund with"}</dt><dd className="font-mono">{usd(amount)}</dd></div>
            </dl>
          ) : (
            <>
              {sheet?.mode === "start" ? (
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
              <Field label={sheet?.mode === "start" ? "Starting allowance (USD)" : "Amount (USD)"}><Input type="number" min={sheet?.mode === "start" ? "0.01" : "1"} step={sheet?.mode === "start" ? "0.01" : "1"} value={amount} onChange={(event) => setAmount(event.target.value)} required className="font-mono" /></Field>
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
