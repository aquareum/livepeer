"use client";

import type { KeyNoticesState } from "@livepeer/api-client";
import type { ApiKey } from "@livepeer/api-client/types";
import { Badge, Button, Card, Field, Input, pressed, Sheet, SortHeading, sortRows, useOperationRefs, type Sorting, type SortValue } from "@livepeer/ui";
import { Ban, Bell, Pencil, Plus, RefreshCw } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";

import { useLink } from "../shell/link";
import { EditKey } from "./edit-key";
import { KeyCell } from "./key-cell";
import { KeyMenu } from "./key-menu";
import { KeyNoticesSheet, type NoticeChanges } from "./key-notices";
import { hasTerms, KeyAccess, KeyDetails, OldKeyBadge, oldKeyWords, type KeyModel, type KeyTerms } from "./key-terms";

/** A key that belongs to the instance, with what it has spent of a budget of its own. */
export interface SharedKeyRow extends ApiKey {
  /** In dollars. Null when the budget couldn't be read. */
  budget: { spent: number; granted: number } | null;
  /** Where its app is told that a generation has ended. Null: nowhere. */
  notices: KeyNoticesState | null;
  /** Where its jobs are listed. */
  jobs: string;
}

type Ask = "revoke" | "add" | "notices" | "edit";
type Change = { row: SharedKeyRow } | { refused: string };

export interface SharedKeysProps {
  /** Whose they are: the instance's name. */
  instance: string;
  keys: SharedKeyRow[];
  /** Null for a reader who may only look. */
  change: {
    create: (label: string, budgetUsd: number, terms: KeyTerms) => Promise<{ row: SharedKeyRow; secret: string } | { refused: string }>;
    revoke: (id: string) => Promise<Change>;
    /** When it ends and what it may run. What is left out stays as it is. */
    edit: (id: string, terms: Partial<KeyTerms>) => Promise<Change>;
    /** A new key in its place, on the same budget. With `keepOld` the old one works for another day. */
    replace: (id: string, keepOld: boolean) => Promise<{ row: SharedKeyRow; secret: string } | { refused: string }>;
    /** `operationRef` names this one addition, so trying it again adds nothing more. */
    addBudget: (id: string, amountUsd: number, operationRef: string) => Promise<Change>;
  } & NoticeChanges | null;
}

/** What pressing a column's name orders the keys by. */
const SORTS: Readonly<Record<string, (key: SharedKeyRow) => SortValue>> = {
  key: (key) => key.label,
  spent: (key) => key.budget?.spent,
  used: (key) => (key.last_used_at ? Date.parse(key.last_used_at) : null),
};

const dollars = (value: number) => new Intl.NumberFormat("en", { style: "currency", currency: "USD" }).format(value);
const day = (value: string) => new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value));
const FAILED = "That didn’t go through. Reload the page to see how the key stands before trying again.";

/** An amount of dollars as it is typed. Null until it is one. */
export function dollarsOf(typed: string): number | null {
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(typed.trim())) return null;
  const amount = Number(typed);
  return amount > 0 ? amount : null;
}

export function BudgetField({ label, hint, value, onChange }: { label: string; hint: string; value: string; onChange: (value: string) => void }) {
  return (
    <Field label={label} hint={hint}>
      <Input value={value} onChange={(event) => onChange(event.target.value)} inputMode="decimal" placeholder="50" required />
    </Field>
  );
}

/** The instance's own keys: what each has spent, and what can be done with it. */
export function SharedKeys({ keys, change, onChange, onReplace, models, newKey }: Omit<SharedKeysProps, "instance"> & { onChange: (row: SharedKeyRow) => void; onReplace: (row: SharedKeyRow) => void; models: ReadonlyArray<KeyModel>; newKey: ReactNode }) {
  const Link = useLink();
  const refs = useOperationRefs();
  const [asked, setAsked] = useState<{ about: SharedKeyRow; what: Ask } | null>(null);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [sorting, setSorting] = useState<Sorting | null>(null);
  const by = sorting && SORTS[sorting.key];
  const listed = by ? sortRows(keys, by, sorting.descending) : keys;
  const heading = (name: string) => ({ name, sorting, onSort: () => setSorting(pressed(sorting, name, keys.map((key) => SORTS[name]?.(key)))) });

  // The column is there once a key has something to say in it.
  const terms = keys.some(hasTerms);

  const ask = (about: SharedKeyRow, what: Ask) => {
    setError(null);
    setAmount("");
    setAsked({ about, what });
  };
  const carryOut = async (act: () => Promise<Change>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    const result = await act().catch((): Change => ({ refused: FAILED }));
    setBusy(false);
    if ("refused" in result) {
      setError(result.refused);
      return false;
    }
    onChange(result.row);
    setAsked(null);
    return true;
  };
  const add = async (event: FormEvent) => {
    event.preventDefault();
    const usd = dollarsOf(amount);
    if (!asked || !change || usd === null) return;
    const addition = `${asked.about.id} ${usd}`;
    if (await carryOut(() => change.addBudget(asked.about.id, usd, refs.of(addition)))) refs.done(addition);
  };

  return (
    <div>
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-body font-semibold">Shared keys</h2>
          <p className="mt-0.5 text-caption text-muted-foreground">For apps and backends, each with its own budget.</p>
        </div>
        {newKey}
      </div>
      {keys.length === 0 ? (
        <Card className="px-4 py-3 text-caption text-muted-foreground">No shared keys yet.</Card>
      ) : (
        <Card className="@container overflow-hidden">
          <table className="w-full table-fixed border-collapse text-left text-[13px]">
            <caption className="sr-only">Shared keys</caption>
            {/* A narrow list has no headings. The row stays, with no height, because it is what gives the columns their widths. */}
            <thead className="@max-lg:[&_th]:h-0 @max-lg:[&_th]:p-0 @max-lg:[&_th>*]:hidden">
              <tr className="border-hairline text-[11px] @lg:border-b uppercase tracking-[0.04em] text-subtle-foreground">
                <SortHeading {...heading("key")} className="h-9 px-4 font-medium">Key</SortHeading>
                <SortHeading {...heading("spent")} className="hidden h-9 w-[160px] px-4 font-medium @lg:table-cell">Spent</SortHeading>
                {terms ? <th scope="col" className="hidden h-9 w-[220px] px-4 font-medium @4xl:table-cell">Access</th> : null}
                <SortHeading {...heading("used")} className="hidden h-9 w-[140px] px-4 font-medium @2xl:table-cell">Last used</SortHeading>
                <th scope="col" className="h-9 w-[52px] px-2"><span className="sr-only">Change</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {listed.map((key) => {
                const spent = key.budget ? `${dollars(key.budget.spent)}${key.status === "revoked" ? "" : ` of ${dollars(key.budget.granted)}`}` : "See its jobs";
                const jobs = <Link href={key.jobs} className="underline-offset-2 hover:underline" aria-label={`${spent}. See the jobs ${key.label} ran`}>{spent}</Link>;
                const used = key.last_used_at ? day(key.last_used_at) : "Never";
                return (
                  <tr key={key.id}>
                    <td className="py-3.5 pl-4 pr-1 @lg:py-2.5 @lg:pr-4"><KeyCell of={key}>
                      <span className="flex flex-wrap items-center gap-x-2 font-medium">
                        <span className="truncate">{key.label}</span>
                        {key.status === "revoked" ? <Badge tone="warn">Revoked</Badge> : null}
                        {key.status === "expired" ? <Badge tone="warn">Ended</Badge> : <OldKeyBadge of={key} />}
                      </span>
                      <KeyDetails of={key} models={models} />
                      {key.notices?.problem ? <span className="block text-caption text-destructive">The last notice didn’t arrive</span> : null}
                      <span className="mt-1 block truncate text-muted-foreground @lg:hidden">{jobs}</span>
                      {hasTerms(key) ? <KeyAccess of={key} models={models} className="mt-0.5 text-muted-foreground @lg:hidden" /> : null}
                    </KeyCell></td>
                    <td className="hidden truncate px-4 tabular-nums @lg:table-cell">{jobs}</td>
                    {terms ? <td className="hidden px-4 @4xl:table-cell"><KeyAccess of={key} models={models} className={hasTerms(key) ? undefined : "text-muted-foreground"} /></td> : null}
                    <td className="hidden px-4 text-muted-foreground @2xl:table-cell">{used}</td>
                    <td className="px-2 py-1 text-right">
                      {change && key.status !== "revoked" ? (
                        <KeyMenu
                          name={key.label}
                          about={[`${key.prefix}…`, ...(key.created_by ? [`Made by ${key.created_by}`] : []), key.last_used_at ? `Last used ${used}` : "Never used", ...(key.replaced_until ? [oldKeyWords(key.replaced_until)] : [])]}
                          actions={[
                            { label: "Edit", icon: Pencil, run: () => ask(key, "edit") },
                            { label: "Add budget", icon: Plus, run: () => ask(key, "add") },
                            { label: "Notices", icon: Bell, run: () => ask(key, "notices") },
                            ...(key.status === "expired" ? [] : [{ label: "Replace", icon: RefreshCw, run: () => onReplace(key) }]),
                            { label: "Revoke", icon: Ban, run: () => ask(key, "revoke"), ends: true },
                          ]}
                        />
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {change ? <KeyNoticesSheet about={asked?.what === "notices" ? asked.about : null} change={change} onChange={onChange} onClose={() => setAsked(null)} /> : null}

      <Sheet open={asked?.what === "edit"} onOpenChange={(open) => !open && setAsked(null)} title={`Edit “${asked?.about.label ?? ""}”`}>
        {asked && change ? (
          <EditKey
            key={asked.about.id}
            of={asked.about}
            models={models}
            save={(_typed, terms) => change.edit(asked.about.id, terms)}
            onSaved={({ row }) => {
              onChange(row);
              setAsked(null);
            }}
          />
        ) : null}
      </Sheet>

      <Sheet open={asked?.what === "add"} onOpenChange={(open) => !open && setAsked(null)} title={`Add to ${asked?.about.label ?? ""}’s budget`} description="It comes out of your funding and can be spent straight away.">
        <form onSubmit={add} className="flex flex-col gap-4">
          <BudgetField label="Amount in dollars" hint={asked?.about.budget ? `${dollars(Math.max(0, asked.about.budget.granted - asked.about.budget.spent))} is left now.` : ""} value={amount} onChange={setAmount} />
          {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
          <Button type="submit" variant="primary" disabled={busy || dollarsOf(amount) === null}>{busy ? "Adding…" : "Add budget"}</Button>
        </form>
      </Sheet>

      <Sheet open={asked?.what === "revoke"} onOpenChange={(open) => !open && setAsked(null)} title={`Revoke “${asked?.about.label ?? ""}”?`} description="Anything using this key stops working straight away, and what’s left of its budget goes back to your funding. This can’t be undone.">
        {error ? <p role="alert" className="mb-3 text-caption text-destructive">{error}</p> : null}
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setAsked(null)}>Keep it</Button>
          <Button variant="destructive" className="flex-1" disabled={busy} onClick={() => void (asked && change && carryOut(() => change.revoke(asked.about.id)))}>{busy ? "Revoking…" : "Revoke key"}</Button>
        </div>
      </Sheet>
    </div>
  );
}
