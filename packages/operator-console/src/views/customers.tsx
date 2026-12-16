"use client";

import type { Customer, CustomerKey, DataSource, UsageEntry } from "@livepeer/api-client";
import { Badge, Button, Field, Input, Sheet } from "@livepeer/ui";
import { ArrowLeft, Plus } from "lucide-react";
import { useState, type ComponentType, type FormEvent, type ReactNode } from "react";

import { ago, count, usd } from "../components/format";
import { ConsolePage, GapNote, ModelName, Panel, Stat, Status } from "../components/parts";
import { Table } from "../components/table";
import { When } from "../components/when";
import { useOperatorCan } from "../shell/role";

type LinkType = ComponentType<{ href: string; className?: string; children: ReactNode }>;

/** What a change to a customer answers with: how they are now, or why nothing changed. */
export type CustomerChanged = { ok: true; customer: Customer } | { ok: false; error: string };

const nameOf = (customer: Pick<Customer, "name" | "external_id">) => customer.name ?? customer.external_id;
const spentWords = (customer: Customer) => (customer.limit ? `${usd(customer.spent.amount)} of ${usd(customer.limit.amount)}` : usd(customer.spent.amount));

const NOTE = "Customers are simulated. The engine doesn't let an instance hold a budget with no signed-in person behind it yet, so your backend can't make them for real, and nothing here is charged.";

export interface CustomersViewProps {
  customers: Customer[];
  /** Whether the connected provider keeps customers at all. */
  supported: boolean;
  /** Whether customers pay the instance, or its owner pays for what they run. */
  selling: boolean;
  create: (input: { external_id: string; name: string | null; email: string | null }) => Promise<CustomerChanged>;
  Link: LinkType;
  sources: ReadonlyArray<{ name: string; source: DataSource }>;
}

/** The people an owner's own product serves, made by its backend. None of them signs in here. */
export function CustomersView({ customers: initial, supported, selling, create, Link, sources }: CustomersViewProps) {
  const can = useOperatorCan();
  const [customers, setCustomers] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ external_id: "", name: "", email: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await create({ external_id: draft.external_id, name: draft.name.trim() || null, email: draft.email.trim() || null }).catch((): CustomerChanged => ({ ok: false, error: "The customer wasn't made. Try again." }));
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setCustomers((current) => [result.customer, ...current.filter((entry) => entry.id !== result.customer.id)]);
    setAdding(false);
    setDraft({ external_id: "", name: "", email: "" });
  };

  return (
    <ConsolePage
      title="Customers"
      description={selling ? "The people your own product serves. Your backend makes them, and each pays for what they run from a balance of their own." : "The people your own product serves. Your backend makes them, and you pay for what they run."}
      sources={sources}
      {...(supported ? { note: NOTE } : {})}
      actions={supported && can("adjust_account") ? <Button size="sm" variant="primary" onClick={() => setAdding(true)}><Plus />Add customer</Button> : null}
    >
      {supported ? (
        <Table
          caption="Customers"
          rows={customers}
          rowKey={(customer) => customer.id}
          empty="No customers yet. Your backend makes one the first time it runs something for someone."
          columns={[
            {
              key: "name", header: "Customer",
              cell: (customer) => (
                <>
                  <Link href={`/admin/customers/${encodeURIComponent(customer.id)}`} className="font-medium text-foreground underline-offset-2 hover:underline">{nameOf(customer)}</Link>
                  <span className="block font-mono text-[11px] text-subtle-foreground">{customer.external_id}</span>
                </>
              ),
            },
            { key: "email", header: "Email", cell: (customer) => <span className="text-muted-foreground">{customer.email ?? "—"}</span>, wide: true },
            { key: "status", header: "Status", cell: (customer) => <Badge tone={customer.status === "active" ? "live" : "neutral"}>{customer.status}</Badge> },
            { key: "jobs", header: "Jobs", cell: (customer) => count(customer.jobs), mono: true, align: "right", wide: true },
            { key: "spent", header: "Spent", cell: (customer) => spentWords(customer), mono: true, align: "right" },
            { key: "seen", header: "Last job", cell: (customer) => ago(customer.last_used_at), mono: true, align: "right", wide: true },
          ]}
        />
      ) : (
        <div className="rounded-card border border-dashed border-input px-6 py-12 text-center text-[13px] text-muted-foreground">
          The connected payment provider doesn&rsquo;t keep customers yet. Until it does, what your product runs is counted against the key it uses.
        </div>
      )}

      <Sheet open={adding} onOpenChange={setAdding} title="Add a customer" description="Your backend does this with your own id for them. Adding one by hand with the same id gives the same customer.">
        <form onSubmit={submit} className="flex flex-col gap-3">
          <Field label="Your id for them"><Input value={draft.external_id} onChange={(event) => setDraft({ ...draft, external_id: event.target.value })} placeholder="acct_2101" required maxLength={120} className="font-mono" /></Field>
          <Field label="Name" hint="Optional."><Input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} maxLength={80} /></Field>
          <Field label="Email" hint="Optional. Nothing is sent to it."><Input type="email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} maxLength={200} /></Field>
          {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
          <Button type="submit" variant="primary" disabled={busy || draft.external_id.trim() === ""}>{busy ? "Adding…" : "Add customer"}</Button>
        </form>
      </Sheet>
    </ConsolePage>
  );
}

export interface CustomerDetailProps {
  customer: Customer;
  usage: UsageEntry[];
  keys: CustomerKey[];
  selling: boolean;
  setStatus: (status: Customer["status"]) => Promise<CustomerChanged>;
  /** Null takes the limit away. */
  setLimit: (limitUsd: number | null) => Promise<CustomerChanged>;
  createKey: (label: string) => Promise<{ ok: true; key: CustomerKey; secret: string } | { ok: false; error: string }>;
  revokeKey: (keyId: string) => Promise<{ ok: true; key: CustomerKey } | { ok: false; error: string }>;
  Link: LinkType;
  sources: ReadonlyArray<{ name: string; source: DataSource }>;
}

export function CustomerDetailView({ customer: initial, usage, keys: initialKeys, selling, setStatus, setLimit, createKey, revokeKey, Link, sources }: CustomerDetailProps) {
  const can = useOperatorCan();
  const [customer, setCustomer] = useState(initial);
  const [keys, setKeys] = useState(initialKeys);
  const [sheet, setSheet] = useState<"limit" | "inactive" | "key" | { revoking: CustomerKey } | null>(null);
  const [limit, setLimitText] = useState(initial.limit?.amount ?? "");
  const [keyLabel, setKeyLabel] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = customer.status === "active";
  const manages = can("adjust_account");

  const close = () => {
    setSheet(null);
    setSecret(null);
    setKeyLabel("");
    setError(null);
  };
  /** Runs a change, and closes what asked for it once it has gone through. */
  const run = async <T extends { ok: true }>(change: () => Promise<T | { ok: false; error: string }>, done: (result: T) => void, stay = false) => {
    setBusy(true);
    setError(null);
    const result = await change().catch(() => ({ ok: false as const, error: "That change didn't apply. Try again." }));
    setBusy(false);
    if (!result.ok) return setError(result.error);
    done(result);
    if (!stay) close();
  };
  const changed = (result: { customer: Customer }) => setCustomer(result.customer);

  return (
    <ConsolePage
      title={nameOf(customer)}
      description={customer.email ?? customer.external_id}
      sources={sources}
      note={NOTE}
      actions={
        manages ? (
          <>
            <Button size="sm" onClick={() => { setLimitText(customer.limit?.amount ?? ""); setSheet("limit"); }}>{customer.limit ? "Change limit" : "Set a limit"}</Button>
            <Button size="sm" variant={active ? "outline" : "primary"} disabled={busy} onClick={() => (active ? setSheet("inactive") : void run(() => setStatus("active"), changed))}>{active ? "Make inactive" : "Make active"}</Button>
          </>
        ) : null
      }
    >
      <Link href="/admin/customers" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" />Customers</Link>
      {error && sheet === null ? <p role="alert" className="mb-4 text-[13px] text-destructive">{error}</p> : null}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Spent" value={usd(customer.spent.amount)} hint={`${count(customer.jobs)} ${customer.jobs === 1 ? "job" : "jobs"}`} />
        <Stat label="Limit" value={customer.limit ? usd(customer.limit.amount) : "None"} hint={customer.limit ? `${usd(Number(customer.limit.amount) - Number(customer.spent.amount))} left` : undefined} about="The most they may spend. A job past it is refused. With no limit, what they run is paid from your own budget." />
        <Stat label="Status" value={<Badge tone={active ? "live" : "neutral"}>{customer.status}</Badge>} hint={`last job ${ago(customer.last_used_at)}`} />
        <Stat label="Your id" value={<span className="block truncate font-mono text-[15px]">{customer.external_id}</span>} />
      </div>
      {customer.limit ? null : <GapNote>{selling ? "A customer who pays you needs a balance, so set a limit for what they have paid for." : "With no limit, what they run is paid from your own budget and only counted here."}</GapNote>}

      <Panel title="Keys" description="For a customer whose own code calls this instance. Your backend needs none: it uses your key and their id." actions={manages && active ? <Button size="sm" onClick={() => setSheet("key")}><Plus />Make a key</Button> : null}>
        <Table
          caption="Keys"
          rows={keys}
          rowKey={(key) => key.id}
          empty="They have no key of their own."
          columns={[
            { key: "label", header: "Key", cell: (key) => <><span className="font-medium">{key.label}</span><span className="block font-mono text-[11px] text-subtle-foreground">{key.prefix}…</span></> },
            { key: "status", header: "Status", cell: (key) => <Status value={key.revoked_at ? "revoked" : active ? "active" : "refused"} /> },
            { key: "created", header: "Made", cell: (key) => <When at={key.created_at} />, mono: true, align: "right", wide: true },
            ...(manages ? [{ key: "act", header: "", align: "right" as const, cell: (key: CustomerKey) => (key.revoked_at ? null : <Button size="sm" variant="ghost" onClick={() => setSheet({ revoking: key })}>Revoke</Button>) }] : []),
          ]}
        />
      </Panel>

      <Panel title="Usage" actions={<Link href={`/admin/jobs?q=${encodeURIComponent(customer.id)}`} className="text-[12px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">Open in Jobs</Link>}>
        <Table
          caption="Usage"
          rows={usage}
          rowKey={(entry) => entry.id}
          empty="They haven't run anything yet."
          columns={[
            { key: "app", header: "Model or service", cell: (entry) => <ModelName app={entry.app} /> },
            { key: "status", header: "Status", cell: (entry) => <Status value={entry.status} /> },
            { key: "cost", header: selling ? "Network cost" : "Cost", cell: (entry) => usd(entry.wholesale.amount, 3), mono: true, align: "right" },
            { key: "when", header: "When", cell: (entry) => <When at={entry.created_at} />, mono: true, align: "right", wide: true },
          ]}
        />
      </Panel>

      <Sheet open={sheet === "limit"} onOpenChange={(open) => !open && close()} title={customer.limit ? "Change the limit" : "Set a limit"} description="The most this customer may spend. It is set aside from your funding, and a job past it is refused.">
        <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); void run(() => setLimit(Number(limit)), changed); }}>
          <Field label="Limit, in dollars"><Input type="number" min="0.01" step="0.01" value={limit} onChange={(event) => setLimitText(event.target.value)} required className="font-mono" /></Field>
          {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
          <Button type="submit" variant="primary" disabled={busy || !(Number(limit) > 0)}>{busy ? "Saving…" : "Save limit"}</Button>
          {customer.limit ? <Button variant="ghost" disabled={busy} onClick={() => void run(() => setLimit(null), changed)}>Remove the limit</Button> : null}
        </form>
      </Sheet>

      <Sheet open={sheet === "inactive"} onOpenChange={(open) => !open && close()} title={`Make ${nameOf(customer)} inactive?`} description="Nothing more runs for them and their keys are refused, until you make them active again. Nothing is deleted.">
        {error ? <p role="alert" className="mb-3 text-caption text-destructive">{error}</p> : null}
        <div className="flex gap-2">
          <Button className="flex-1" onClick={close}>Keep active</Button>
          <Button variant="destructive" className="flex-1" disabled={busy} onClick={() => void run(() => setStatus("inactive"), changed)}>Make inactive</Button>
        </div>
      </Sheet>

      <Sheet open={sheet === "key"} onOpenChange={(open) => !open && close()} title={secret ? "Copy the key now" : "Make a key"} description={secret ? "It's shown once. Give it to the customer somewhere safe." : "It runs jobs as this customer and nothing else."}>
        {secret ? (
          <div className="flex flex-col gap-3">
            <p className="break-all rounded-field bg-muted px-3 py-2.5 font-mono text-[12px]">{secret}</p>
            <Button variant="primary" onClick={close}>Done</Button>
          </div>
        ) : (
          <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); void run(() => createKey(keyLabel), (result) => { setKeys((current) => [result.key, ...current]); setSecret(result.secret); }, true); }}>
            <Field label="Label"><Input value={keyLabel} onChange={(event) => setKeyLabel(event.target.value)} placeholder="Production" required maxLength={60} /></Field>
            {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
            <Button type="submit" variant="primary" disabled={busy || keyLabel.trim() === ""}>{busy ? "Making…" : "Make key"}</Button>
          </form>
        )}
      </Sheet>

      <Sheet open={typeof sheet === "object" && sheet !== null} onOpenChange={(open) => !open && close()} title="Revoke this key?" description="Anything using it stops working straight away. This can't be undone.">
        {error ? <p role="alert" className="mb-3 text-caption text-destructive">{error}</p> : null}
        <div className="flex gap-2">
          <Button className="flex-1" onClick={close}>Keep it</Button>
          <Button variant="destructive" className="flex-1" disabled={busy} onClick={() => { if (typeof sheet === "object" && sheet) { const { id } = sheet.revoking; void run(() => revokeKey(id), (result) => setKeys((current) => current.map((key) => (key.id === result.key.id ? result.key : key)))); } }}>Revoke key</Button>
        </div>
      </Sheet>
    </ConsolePage>
  );
}
