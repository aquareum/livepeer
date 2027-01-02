"use client";

import type { DataSource, OperatorWorkspaceDetail, Plan, UsageEntry } from "@livepeer/api-client";
import { answered, Badge, Button, Chip, Sheet, cn, useOperationRefs } from "@livepeer/ui";
import { ArrowLeft } from "lucide-react";
import { useState, type ComponentType, type ReactNode } from "react";

import { UNCONFIRMED_ADDITION, type AddMoneyResult } from "../components/add-money";
import { ago, count, day, label, moment, usd } from "../components/format";
import { PlanChangeSheet, type PlanChoice } from "../components/plan-change";
import { ConsolePage, GapNote, ModelName, Panel, Stat, Status } from "../components/parts";
import { SearchField } from "../components/search-field";
import { Table } from "../components/table";
import { When } from "../components/when";
import { useOperatorCan } from "../shell/role";
import { usePeopleInvitations, type PeopleInvitationsProps } from "./people-invitations";

type LinkType = ComponentType<{ href: string; className?: string; children: ReactNode }>;
type Sources = ReadonlyArray<{ name: string; source: DataSource }>;

const LINK = "whitespace-nowrap font-medium text-foreground underline-offset-2 hover:underline";
const userHref = (id: string) => `/console/customers/${encodeURIComponent(id)}`;

/** One line of the list: a workspace, or someone an owner's own backend made, who works nowhere here. */
export interface WorkspaceRow {
  id: string;
  name: string;
  href: string;
  /** The company's own, which the instance pays for. */
  company: boolean;
  paused: boolean;
  /** How many people are in it. Null for a customer of the owner's product, who never signs in here. */
  people: number | null;
  spent: number | null;
  left: number | null;
}

export interface WorkspacesViewProps {
  rows: WorkspaceRow[];
  /** What the list was searched for, or empty. */
  search: string;
  searching?: boolean;
  onSearch?: (query: string) => void;
  /** The links that let new people make an account, each with a workspace of their own. */
  invitations: Omit<PeopleInvitationsProps, "Link">;
  Link: LinkType;
  sources: Sources;
}

const amount = (value: number | null) => (value === null ? "—" : usd(value));

/** Everyone who makes things here, by the workspace that pays: the company's first, then its customers'. */
export function WorkspacesView({ rows, search, searching = false, onSearch, invitations, Link, sources }: WorkspacesViewProps) {
  const invite = usePeopleInvitations({ ...invitations, Link });
  return (
    <ConsolePage title="Workspaces" description="Everyone works in a workspace, and it pays for what they make." sources={sources} actions={invite.action}>
      <div className="mb-4"><SearchField label="Search workspaces" search={search} placeholder="Search by workspace, name or email" searching={searching} onSearch={onSearch} /></div>
      <div aria-busy={searching} className={cn("transition-opacity duration-200", searching && "opacity-60")}>
        <Table
          caption="Workspaces"
          rows={rows}
          rowKey={(row) => row.id}
          empty={search ? `Nothing matches “${search}”.` : "No workspaces yet. Everyone who signs up gets one."}
          columns={[
            {
              key: "name", header: "Workspace", sort: (row) => row.name,
              cell: (row) => (
                <span className="flex items-center gap-2">
                  <Link href={row.href} className={LINK}>{row.name}</Link>
                  {row.company ? <Badge>Yours</Badge> : null}
                  {row.paused ? <Badge tone="warn">Suspended</Badge> : null}
                </span>
              ),
            },
            { key: "pays", header: "Who pays", sort: (row) => (row.company ? 0 : 1), cell: (row) => <span className="text-muted-foreground">{row.company ? "You" : "They do"}</span>, wide: true },
            { key: "people", header: "People", sort: (row) => row.people, cell: (row) => (row.people === null ? "—" : count(row.people)), mono: true, align: "right", wide: true },
            { key: "spent", header: "Spent", sort: (row) => row.spent, cell: (row) => amount(row.spent), mono: true, align: "right", wide: true },
            { key: "left", header: "Left", sort: (row) => row.left, cell: (row) => amount(row.left), mono: true, align: "right" },
          ]}
        />
      </div>
      {invite.panel}
    </ConsolePage>
  );
}

export interface WorkspaceDetailProps {
  workspace: OperatorWorkspaceDetail;
  plans: Plan[];
  plansSupported: boolean;
  usage: UsageEntry[];
  keys: Array<{ id: string; label: string; created: string; revoked: boolean }>;
  Link: LinkType;
  setStatus: (status: "active" | "paused") => Promise<void>;
  assignPlan: (planId: string | null) => Promise<void>;
  topUp: (amountUsd: number, operationRef: string) => Promise<AddMoneyResult>;
  sources: Sources;
}

const TOP_UPS = [25, 50, 100, 250];

export function WorkspaceDetailView({ workspace, plans, plansSupported, usage, keys, Link, setStatus, assignPlan, topUp, sources }: WorkspaceDetailProps) {
  const can = useOperatorCan();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [suspending, setSuspending] = useState(false);
  const [adding, setAdding] = useState(false);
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

  return (
    <ConsolePage
      title={workspace.name}
      detail={company ? "Your company’s own. You pay for what is made in it." : `Owned by ${workspace.owner_name} · opened ${day(workspace.created_at)}`}
      sources={sources}
      actions={
        <>
          {can("adjust_account") ? <Button size="sm" onClick={() => setAdding(true)}>{company ? "Add to budget" : "Add credit"}</Button> : null}
          {can("suspend_account") && !company ? (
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
        actions={company ? <Link href="/console/team" className="shrink-0 text-[13px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">{can("manage_team") ? "Manage on Team" : "See the team"}</Link> : null}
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
            { key: "jobs", header: "Jobs", sort: (member) => member.jobs, cell: (member) => count(member.jobs), mono: true, align: "right", wide: true },
            { key: "active", header: "Last active", sort: (member) => moment(member.last_used_at), cell: (member) => ago(member.last_used_at), mono: true, align: "right", wide: true },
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

      <Panel title="Usage">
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
      </Panel>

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

      <Sheet open={adding} onOpenChange={setAdding} title={company ? "Add to budget" : "Add credit"} description={`A one-off addition to what ${workspace.name} may spend, set aside from your funding.`}>
        <div className="mb-4 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Amount">
          {TOP_UPS.map((value) => (
            <Chip key={value} role="radio" aria-checked={amount === value} selected={amount === value} onClick={() => setAmount(value)} className="font-mono">{usd(value, 0)}</Chip>
          ))}
        </div>
        <Button variant="primary" className="w-full" disabled={busy !== null} onClick={() => void addCredit()}>
          Add {usd(amount, 0)}
        </Button>
      </Sheet>
    </ConsolePage>
  );
}
