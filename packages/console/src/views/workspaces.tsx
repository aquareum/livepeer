"use client";

import type { DataSource, OperatorWorkspaceDetail, Plan, UsageEntry } from "@livepeer/api-client";
import { answered, Badge, Button, Chip, Field, Input, Segmented, Select, Sheet, cn, useOperationRefs } from "@livepeer/ui";
import { ArrowLeft, Plus } from "lucide-react";
import { useState, type ComponentType, type FormEvent, type ReactNode } from "react";

import { UNCONFIRMED_ADDITION, type AddMoneyResult } from "../components/add-money";
import { ago, count, day, label, moment, usd } from "../components/format";
import { PlanChangeSheet, type PlanChoice } from "../components/plan-change";
import { ConsolePage, GapNote, ModelName, Panel, Stat, Status } from "../components/parts";
import { SearchField } from "../components/search-field";
import { Table } from "../components/table";
import { When } from "../components/when";
import { useOperatorCan } from "../shell/role";

type LinkType = ComponentType<{ href: string; className?: string; children: ReactNode }>;
type Sources = ReadonlyArray<{ name: string; source: DataSource }>;

const LINK = "whitespace-nowrap font-medium text-foreground underline-offset-2 hover:underline";
const userHref = (id: string) => `/console/customers/${encodeURIComponent(id)}`;

/** A workspace, whoever it belongs to. */
export interface WorkspaceRow {
  id: string;
  name: string;
  paused: boolean;
  /** Whether it is the company's own, which the instance pays for. Anyone else's is its owner's, a teammate's included. */
  yours: boolean;
  people: number;
  spent: number | null;
  left: number | null;
}

const amount = (value: number | null) => (value === null ? "—" : usd(value));

export interface WorkspacesViewProps {
  /** The company's first. */
  workspaces: WorkspaceRow[];
  /** What they were searched for, or empty. */
  search: string;
  searching?: boolean;
  onSearch?: (query: string) => void;
  create: (name: string, amountUsd: number, operationRef: string) => Promise<{ ok: true; id: string } | { ok: false; error: string }>;
  open: (id: string) => void;
  Link: LinkType;
  sources: Sources;
}

const WHOSE = [{ value: "all", label: "All" }, { value: "yours", label: "Your team" }, { value: "others", label: "Everyone else’s" }] as const;
type Whose = (typeof WHOSE)[number]["value"];

/** The workspaces on the instance: the company's own, made here, and those its customers made or share. Someone who works alone is on Customers. */
export function WorkspacesView({ workspaces, search, searching = false, onSearch, create, open, Link, sources }: WorkspacesViewProps) {
  const can = useOperatorCan();
  const refs = useOperationRefs();
  const [whose, setWhose] = useState<Whose>("all");
  const [making, setMaking] = useState(false);
  const [name, setName] = useState("");
  const [amountUsd, setAmountUsd] = useState(50);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const listed = whose === "all" ? workspaces : workspaces.filter((workspace) => workspace.yours === (whose === "yours"));

  const make = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const what = `${name.trim()} ${amountUsd}`;
    const made = await answered(create(name.trim(), amountUsd, refs.of(what))).catch(() => ({ ok: false as const, error: "That workspace wasn't made. Try again." }));
    setBusy(false);
    if (!made.ok) return setError(made.error);
    refs.done(what);
    setMaking(false);
    open(made.id);
  };

  return (
    <ConsolePage title="Workspaces" description="You pay for your team’s. Everyone else pays for their own." sources={sources} actions={can("manage_team") ? <Button size="sm" variant="primary" onClick={() => { setName(""); setError(null); setMaking(true); }}><Plus />New workspace</Button> : null}>
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented size="sm" label="Whose" value={whose} onValueChange={setWhose} options={WHOSE} />
        <SearchField label="Search workspaces" search={search} placeholder="Search by name or person" searching={searching} onSearch={onSearch} />
      </div>
      <div aria-busy={searching} className={cn("transition-opacity duration-200", searching && "opacity-60")}>
        <WorkspaceTable rows={listed} empty={search ? `No workspace matches “${search}”. Someone who works alone is on Customers.` : "No shared workspaces yet. Someone who works alone is on Customers."} marked={whose === "all"} Link={Link} />
      </div>
      <Sheet open={making} onOpenChange={setMaking} title="New workspace" description="It’s your team’s, with its own budget, library and people. You choose who is in it.">
        <form onSubmit={(event) => void make(event)} className="flex flex-col gap-4">
          <Field label="Name"><Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Marketing" maxLength={60} required autoFocus /></Field>
          <div>
            <span className="mb-1.5 block text-caption font-medium">Budget</span>
            <Amounts value={amountUsd} onChange={setAmountUsd} />
          </div>
          {error ? <p role="alert" className="text-[13px] text-destructive">{error}</p> : null}
          <Button type="submit" variant="primary" disabled={busy || name.trim().length < 2}>{busy ? "Making…" : "Make workspace"}</Button>
        </form>
      </Sheet>
    </ConsolePage>
  );
}

function Amounts({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Amount">
      {TOP_UPS.map((each) => (
        <Chip key={each} role="radio" aria-checked={value === each} selected={value === each} onClick={() => onChange(each)} className="font-mono">{usd(each, 0)}</Chip>
      ))}
    </div>
  );
}

/** `marked` is whether the list mixes the company's own with others', so its own say so. */
function WorkspaceTable({ rows, empty, marked, Link }: { rows: WorkspaceRow[]; empty: string; marked: boolean; Link: LinkType }) {
  return (
    <Table
      caption="Workspaces"
      rows={rows}
      rowKey={(row) => row.id}
      empty={empty}
      columns={[
        {
          key: "name", header: "Workspace", sort: (row) => row.name,
          cell: (row) => (
            <span className="flex items-center gap-2">
              <Link href={`/console/workspaces/${encodeURIComponent(row.id)}`} className={LINK}>{row.name}</Link>
              {marked && row.yours ? <Badge>Team</Badge> : null}
              {row.paused ? <Badge tone="warn">Suspended</Badge> : null}
            </span>
          ),
        },
        { key: "people", header: "People", sort: (row) => row.people, cell: (row) => count(row.people), mono: true, align: "right", wide: true },
        { key: "spent", header: "Spent", sort: (row) => row.spent, cell: (row) => amount(row.spent), mono: true, align: "right", wide: true },
        { key: "left", header: "Left", sort: (row) => row.left, cell: (row) => amount(row.left), mono: true, align: "right" },
      ]}
    />
  );
}

export interface WorkspaceDetailProps {
  workspace: OperatorWorkspaceDetail;
  plans: Plan[];
  plansSupported: boolean;
  /** What was made in it lately. Null where that can't be listed, and is left out. */
  usage: UsageEntry[] | null;
  keys: Array<{ id: string; label: string; created: string; revoked: boolean }>;
  Link: LinkType;
  setStatus: (status: "active" | "paused") => Promise<void>;
  /** For one of the company's that isn't everyone's: who on the Team could be added, and how people come and go. */
  people?: { addable: Array<{ id: string; name: string }>; add: (userId: string) => Promise<PeopleChanged>; remove: (userId: string) => Promise<PeopleChanged> } | null;
  /** For one of the team's: the most someone may spend in it a month, in dollars. Null is no limit. */
  setLimit?: ((userId: string, usd: number | null) => Promise<PeopleChanged>) | null;
  assignPlan: (planId: string | null) => Promise<void>;
  topUp: (amountUsd: number, operationRef: string) => Promise<AddMoneyResult>;
  sources: Sources;
}

type PeopleChanged = { ok: true } | { ok: false; error: string };

const TOP_UPS = [25, 50, 100, 250];

export function WorkspaceDetailView({ workspace, plans, plansSupported, usage, keys, people = null, setLimit = null, Link, setStatus, assignPlan, topUp, sources }: WorkspaceDetailProps) {
  const can = useOperatorCan();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [suspending, setSuspending] = useState(false);
  const [adding, setAdding] = useState(false);
  const [joining, setJoining] = useState(false);
  const [limiting, setLimiting] = useState<OperatorWorkspaceDetail["members"][number] | null>(null);
  const [chosen, setChosen] = useState("");
  const refs = useOperationRefs();
  const [amount, setAmount] = useState(50);
  // A plan changes what the workspace is billed, so picking one asks before it saves.
  const [choosing, setChoosing] = useState<PlanChoice>(null);
  const paused = workspace.status === "paused";
  // The company's own: the instance pays, so it has no plan, and its people are the Team's.
  const company = workspace.paid_by === "instance";
  const used = (credits: number) => (company ? usd(credits / 100) : count(credits));
  const names = new Map(workspace.members.map((member) => [member.user_id, member.name]));
  const keyLabels = new Map(keys.map((key) => [key.id, key.label]));
  /** Who an entry was run by: a member, a key, or someone who has left. */
  const ranBy = (entry: UsageEntry) => (entry.key_id ? `${keyLabels.get(entry.key_id) ?? entry.key_id} (key)` : (names.get(entry.member_id ?? "") ?? "Former member"));

  const run = async (name: string, action: () => Promise<void>) => {
    setBusy(name);
    setError(null);
    try {
      await answered(action());
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "That change didn't apply.");
    } finally {
      setBusy(null);
    }
  };

  /** Someone comes or goes. */
  const move = (what: string, action: () => Promise<PeopleChanged>) =>
    run(what, async () => {
      const changed = await action();
      if (!changed.ok) setError(changed.error);
    });

  const addCredit = async () => {
    setAdding(false);
    setBusy("topup");
    setError(null);
    const what = String(amount);
    // The server didn't answer: the same amount tried again carries the same reference, so it is added once.
    const result = await answered(topUp(amount, refs.of(what))).catch((): AddMoneyResult => ({ ok: false, error: UNCONFIRMED_ADDITION }));
    if (result.ok) refs.done(what);
    else setError(result.error);
    setBusy(null);
  };

  /** What someone may spend in a month, which opens where it is changed. An owner has none. */
  const limitOf = (member: OperatorWorkspaceDetail["members"][number]) => {
    const words = member.limit ? `${usd(member.limit.spent_usd)} of ${usd(member.limit.usd)}` : "No limit";
    if (!setLimit || !can("manage_team") || member.role === "owner") return <span className="whitespace-nowrap text-muted-foreground">{words}</span>;
    return <button type="button" className={LINK} aria-label={`Change ${member.name}’s limit: ${words}`} onClick={() => setLimiting(member)}>{words}</button>;
  };

  return (
    <ConsolePage
      title={workspace.name}
      detail={company ? (people ? "You choose who is in it, and pay for what is made in it." : "Everyone on your Team is in it. You pay for what is made in it.") : `Owned by ${workspace.owner_name} · opened ${day(workspace.created_at)}`}
      sources={sources}
      actions={
        <>
          {can("adjust_account") ? <Button size="sm" onClick={() => setAdding(true)}>{company ? "Add to budget" : "Add credit"}</Button> : null}
          {can("suspend_account") && (!company || people) ? (
            <Button size="sm" variant={paused ? "primary" : "outline"} disabled={busy !== null} onClick={() => (paused ? run("status", () => setStatus("active")) : setSuspending(true))}>
              {paused ? "Resume" : "Suspend"}
            </Button>
          ) : null}
        </>
      }
    >
      <Link href="/console/workspaces" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" />Workspaces
      </Link>
      {error ? <p role="alert" className="mb-4 text-[13px] text-destructive">{error}</p> : null}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Budget" value={workspace.budget === null ? "—" : usd(workspace.budget)} />
        <Stat label="Spent" value={workspace.spent === null ? "—" : usd(workspace.spent)} />
        <Stat label="Remaining" value={workspace.remaining === null ? "—" : usd(workspace.remaining)} tone={workspace.remaining !== null && workspace.remaining <= 0 && workspace.budget !== 0 ? "negative" : undefined} />
        <Stat label="Status" value={<Status value={workspace.status} />} hint={`${workspace.member_count} ${workspace.member_count === 1 ? "person" : "people"}`} />
      </div>

      <Panel
        title="People"
        description={company ? undefined : "The workspace’s owner decides who is in it, and each person’s role."}
        actions={people && can("manage_team") && people.addable.length > 0 ? <Button size="sm" onClick={() => { setChosen(people.addable[0]!.id); setJoining(true); }}><Plus />Add someone</Button> : null}
      >
        <Table
          caption="People"
          rows={workspace.members}
          rowKey={(member) => member.user_id}
          empty="Nobody is in this workspace."
          columns={[
            { key: "name", header: "Person", sort: (member) => member.name, cell: (member) => <Link href={company ? `/console/team/${encodeURIComponent(member.user_id)}` : userHref(member.user_id)} className={LINK}>{member.name}</Link> },
            { key: "email", header: "Email", sort: (member) => member.email, cell: (member) => <span className="whitespace-nowrap text-muted-foreground">{member.email ?? "—"}</span>, wide: true },
            // A role in the company's is the one on Team, and is shown there.
            ...(company ? [] : [{ key: "role", header: "Role", sort: (member: OperatorWorkspaceDetail["members"][number]) => member.role, cell: (member: OperatorWorkspaceDetail["members"][number]) => <span className="capitalize">{member.role}</span> }]),
            { key: "credits", header: company ? "Spent" : "Credits used", sort: (member) => member.credits, cell: (member) => used(member.credits), mono: true, align: "right" },
            ...(company ? [{ key: "limit", header: "Monthly limit", sort: (member: OperatorWorkspaceDetail["members"][number]) => member.limit?.usd ?? null, cell: (member: OperatorWorkspaceDetail["members"][number]) => limitOf(member), align: "right" as const }] : []),
            { key: "jobs", header: "Jobs", sort: (member) => member.jobs, cell: (member) => count(member.jobs), mono: true, align: "right", wide: true },
            { key: "active", header: "Last active", sort: (member) => moment(member.last_used_at), cell: (member) => ago(member.last_used_at), mono: true, align: "right", wide: true },
            ...(people && can("manage_team") ? [{ key: "remove", header: "", align: "right" as const, cell: (member: OperatorWorkspaceDetail["members"][number]) => (member.role === "owner" ? null : <Button size="sm" variant="ghost" disabled={busy !== null} aria-label={`Remove ${member.name}`} onClick={() => void move("remove", () => people.remove(member.user_id))}>Remove</Button>) }] : []),
          ]}
        />
        {workspace.other_usage.length > 0 ? (
          <p className="mt-3 text-[13px] text-muted-foreground">
            Also charged here:{" "}
            {workspace.other_usage
              .map((row) => `${row.kind === "key" ? `${keyLabels.get(row.id) ?? row.id} (API key)` : "a former member"}, ${used(row.credits)}${company ? "" : " credits"} over ${count(row.jobs)} ${row.jobs === 1 ? "job" : "jobs"}`)
              .join("; ")}
            .
          </p>
        ) : null}
      </Panel>

      {company ? null : <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Plan" description={plansSupported ? "One plan for the whole workspace. It takes effect on its next billing period." : undefined}>
          {plansSupported ? (
            <div className="flex flex-wrap gap-1.5 rounded-card border border-hairline bg-card p-3">
              <Chip selected={workspace.plan_id === null} aria-pressed={workspace.plan_id === null} disabled={busy !== null || !can("adjust_account")} onClick={() => workspace.plan_id !== null && setChoosing("none")}>No plan</Chip>
              {plans.map((plan) => (
                <Chip key={plan.id} selected={workspace.plan_id === plan.id} aria-pressed={workspace.plan_id === plan.id} disabled={busy !== null || !can("adjust_account")} onClick={() => workspace.plan_id !== plan.id && setChoosing(plan)}>
                  {plan.name}
                </Chip>
              ))}
            </div>
          ) : (
            <GapNote>The connected provider doesn't support plans. This workspace pays for what it uses from its allocation.</GapNote>
          )}
        </Panel>
        <Panel title="Invitations" description="People invited who haven't answered.">
          <Table
            caption="Invitations"
            rows={workspace.invitations}
            rowKey={(invitation) => invitation.id}
            empty="Nobody is waiting on an invitation."
            columns={[
              { key: "email", header: "Email", sort: (invitation) => invitation.email, cell: (invitation) => invitation.email ?? "Anyone with the link" },
              { key: "role", header: "Role", sort: (invitation) => invitation.role, cell: (invitation) => <span className="capitalize">{invitation.role}</span> },
              { key: "status", header: "Status", sort: (invitation) => invitation.status, cell: (invitation) => <Status value={invitation.status} /> },
              { key: "expires", header: "Expires", sort: (invitation) => moment(invitation.expires_at), cell: (invitation) => day(invitation.expires_at), mono: true, align: "right" },
            ]}
          />
        </Panel>
      </div>}

      <Panel title="API keys" description="Keys made for this workspace. They spend its budget.">
        <Table
          caption="API keys"
          rows={keys}
          rowKey={(key) => key.id}
          empty="This workspace has no API keys."
          columns={[
            { key: "label", header: "Key", sort: (key) => key.label || key.id, cell: (key) => key.label || key.id },
            { key: "state", header: "Status", sort: (key) => (key.revoked ? "revoked" : "active"), cell: (key) => <Status value={key.revoked ? "revoked" : "active"} /> },
            { key: "created", header: "Created", sort: (key) => moment(key.created), cell: (key) => <When at={key.created} />, mono: true, align: "right" },
          ]}
        />
      </Panel>

      {usage ? <Panel title="Usage">
        <Table
          caption="Usage"
          rows={usage}
          rowKey={(entry) => entry.id}
          empty="Nothing has been made in this workspace yet."
          columns={[
            { key: "app", header: "Capability", sort: (entry) => label(entry.app), cell: (entry) => <ModelName app={entry.app} /> },
            { key: "by", header: "Run by", sort: (entry) => ranBy(entry), cell: (entry) => <span className="whitespace-nowrap text-muted-foreground">{ranBy(entry)}</span> },
            { key: "status", header: "Status", sort: (entry) => entry.status, cell: (entry) => <Status value={entry.status} />, wide: true },
            { key: "cost", header: company ? "Cost" : "Network cost", sort: (entry) => Number(entry.wholesale.amount), cell: (entry) => usd(entry.wholesale.amount, 4), mono: true, align: "right", wide: !company },
            ...(company ? [] : [{ key: "credits", header: "Credits", sort: (entry: UsageEntry) => entry.credits, cell: (entry: UsageEntry) => count(entry.credits), mono: true, align: "right" as const }]),
            { key: "when", header: "When", sort: (entry) => moment(entry.created_at), cell: (entry) => <When at={entry.created_at} />, mono: true, align: "right" },
          ]}
        />
      </Panel> : null}

      <Sheet open={limiting !== null} onOpenChange={(open) => !open && setLimiting(null)} title={`Limit what ${limiting?.name ?? ""} spends`} description="It counts what they make in this workspace, and starts again on the 1st.">
        {limiting && setLimit ? (
          <form
            key={limiting.user_id}
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const typed = String(new FormData(event.currentTarget).get("limit") ?? "").trim();
              setLimiting(null);
              void move("limit", () => setLimit(limiting.user_id, typed === "" ? null : Number(typed)));
            }}
          >
            <Field label="Most they can spend a month (USD)" hint="Leave it empty for no limit."><Input name="limit" type="number" min="0.01" step="0.01" defaultValue={limiting.limit?.usd.toFixed(2) ?? ""} placeholder="No limit" autoFocus className="font-mono" /></Field>
            <Button type="submit" variant="primary">Save</Button>
          </form>
        ) : null}
      </Sheet>

      <Sheet
        open={suspending}
        onOpenChange={setSuspending}
        title={`Suspend ${workspace.name}?`}
        description="Its allocation is paused: nobody can make anything in it and its API keys stop working, until you resume it. Its people can still sign in and work in their other workspaces."
      >
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setSuspending(false)}>Cancel</Button>
          <Button variant="destructive" className="flex-1" onClick={() => { setSuspending(false); void run("status", () => setStatus("paused")); }}>Suspend</Button>
        </div>
      </Sheet>

      <PlanChangeSheet choice={choosing} name={workspace.name} kind="workspace" current={plans.find((plan) => plan.id === workspace.plan_id)?.name ?? null} busy={busy !== null} onClose={() => setChoosing(null)} onConfirm={(planId) => { setChoosing(null); void run("plan", () => assignPlan(planId)); }} />

      {people ? (
        <Sheet open={joining} onOpenChange={setJoining} title="Add someone" description={`They’ll be able to spend from ${workspace.name}. Anyone on your Team can be added.`}>
          <div className="flex flex-col gap-4">
            <Select id="workspace-person" searchLabel="Find someone" groups={[{ options: people.addable.map(({ id, name }) => ({ value: id, label: name })) }]} value={chosen} onValueChange={setChosen} />
            <Button variant="primary" disabled={busy !== null || !chosen} onClick={() => { setJoining(false); void move("add", () => people.add(chosen)); }}>Add</Button>
          </div>
        </Sheet>
      ) : null}

      <Sheet open={adding} onOpenChange={setAdding} title={company ? "Add to budget" : "Add credit"} description={`A one-off addition to what ${workspace.name} may spend, set aside from your funding.`}>
        <div className="mb-4"><Amounts value={amount} onChange={setAmount} /></div>
        <Button variant="primary" className="w-full" disabled={busy !== null} onClick={() => void addCredit()}>
          Add {usd(amount, 0)}
        </Button>
      </Sheet>
    </ConsolePage>
  );
}
