"use client";

import type { DataSource, OperatorWorkspace, OperatorWorkspaceDetail, Plan, UsageEntry } from "@livepeer/api-client";
import { answered, Button, Chip, Sheet, useOperationRefs } from "@livepeer/ui";
import { ArrowLeft } from "lucide-react";
import { useState, type ComponentType, type ReactNode } from "react";

import { UNCONFIRMED_ADDITION, type AddMoneyResult } from "../components/add-money";
import { ago, count, day, label, moment, usd } from "../components/format";
import { Nothing } from "../components/nothing";
import { PlanChangeSheet, type PlanChoice } from "../components/plan-change";
import { ConsolePage, GapNote, ModelName, Panel, Stat, Status } from "../components/parts";
import { Table } from "../components/table";
import { When } from "../components/when";
import { useOperatorCan } from "../shell/role";

type LinkType = ComponentType<{ href: string; className?: string; children: ReactNode }>;
type Sources = ReadonlyArray<{ name: string; source: DataSource }>;

const LINK = "whitespace-nowrap font-medium text-foreground underline-offset-2 hover:underline";
const userHref = (id: string) => `/console/customers/${encodeURIComponent(id)}`;

export interface WorkspacesViewProps {
  workspaces: OperatorWorkspace[];
  /** Whether the connected payment provider has shared accounts at all. */
  supported: boolean;
  Link: LinkType;
  sources: Sources;
}

export function WorkspacesView({ workspaces, supported, Link, sources }: WorkspacesViewProps) {
  return (
    <ConsolePage title="Workspaces" description="Shared accounts: several people, each with a role, spending from one budget on one plan." {...(supported ? { sources } : {})}>
      {supported ? (
        <Table
          caption="Workspaces"
          rows={workspaces}
          rowKey={(workspace) => workspace.id}
          empty="No workspaces yet. One appears here when someone creates it from their account menu."
          columns={[
            { key: "name", header: "Workspace", sort: (workspace) => workspace.name, cell: (workspace) => <Link href={`/console/workspaces/${encodeURIComponent(workspace.id)}`} className={LINK}>{workspace.name}</Link> },
            { key: "owner", header: "Owner", sort: (workspace) => workspace.owner_name, cell: (workspace) => <Link href={userHref(workspace.owner_id)} className="whitespace-nowrap text-muted-foreground underline-offset-2 hover:underline">{workspace.owner_name}</Link>, wide: true },
            { key: "members", header: "Members", sort: (workspace) => workspace.member_count, cell: (workspace) => count(workspace.member_count), mono: true, align: "right" },
            { key: "status", header: "Status", sort: (workspace) => workspace.status, cell: (workspace) => <Status value={workspace.status} /> },
            { key: "plan", header: "Plan", sort: (workspace) => workspace.plan, cell: (workspace) => workspace.plan ?? "—", wide: true },
            { key: "budget", header: "Budget", sort: (workspace) => workspace.budget, cell: (workspace) => (workspace.budget === null ? "—" : usd(workspace.budget)), mono: true, align: "right", wide: true },
            { key: "spent", header: "Spent", sort: (workspace) => workspace.spent, cell: (workspace) => (workspace.spent === null ? "—" : usd(workspace.spent)), mono: true, align: "right" },
            { key: "left", header: "Remaining", sort: (workspace) => workspace.remaining, cell: (workspace) => (workspace.remaining === null ? "—" : usd(workspace.remaining)), mono: true, align: "right" },
          ]}
        />
      ) : (
        // Not a caption under the description: with nothing else on the page it has to read as the page's own empty state.
        <Nothing ahead>
          <p className="font-medium text-foreground">No workspaces</p>
          <p className="mx-auto mt-1 max-w-[52ch]">
            The connected payment provider has no shared accounts, so every budget belongs to one person. Find them on <Link href="/console/customers" className={LINK}>Users</Link>.
          </p>
        </Nothing>
      )}
    </ConsolePage>
  );
}

export interface WorkspaceDetailProps {
  /** How many of the credits an amount is held in are a dollar. */
  creditsPerUsd: number;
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

export function WorkspaceDetailView({ workspace, plans, plansSupported, usage, keys, Link, setStatus, assignPlan, topUp, creditsPerUsd, sources }: WorkspaceDetailProps) {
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
      detail={`Owned by ${workspace.owner_name} · opened ${day(workspace.created_at)}`}
      sources={sources}
      actions={
        <>
          {can("adjust_account") ? <Button size="sm" onClick={() => setAdding(true)}>Add money</Button> : null}
          {can("suspend_account") ? (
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
        <Stat label="Budget" value={workspace.budget === null ? "—" : usd(workspace.budget)} hint="allocation granted" />
        <Stat label="Spent" value={workspace.spent === null ? "—" : usd(workspace.spent)} />
        <Stat label="Remaining" value={workspace.remaining === null ? "—" : usd(workspace.remaining)} tone={workspace.remaining !== null && workspace.remaining <= 0 && workspace.budget !== 0 ? "negative" : undefined} />
        <Stat label="Status" value={<Status value={workspace.status} />} hint={`${workspace.member_count} ${workspace.member_count === 1 ? "member" : "members"}`} />
      </div>

      <Panel title="Members" description="Roles are the workspace's own: its owner handles the plan and balance, admins handle people and keys. Changing them is the workspace owner's to do, and can't be done from here.">
        <Table
          caption="Members"
          rows={workspace.members}
          rowKey={(member) => member.user_id}
          empty="This workspace has no members."
          columns={[
            { key: "name", header: "Member", sort: (member) => member.name, cell: (member) => <Link href={userHref(member.user_id)} className={LINK}>{member.name}</Link> },
            { key: "email", header: "Email", sort: (member) => member.email, cell: (member) => <span className="whitespace-nowrap text-muted-foreground">{member.email ?? "—"}</span>, wide: true },
            { key: "role", header: "Role", sort: (member) => member.role, cell: (member) => <span className="capitalize">{member.role}</span> },
            { key: "credits", header: "Spent", sort: (member) => member.credits, cell: (member) => usd(member.credits / creditsPerUsd), mono: true, align: "right" },
            { key: "jobs", header: "Jobs", sort: (member) => member.jobs, cell: (member) => count(member.jobs), mono: true, align: "right", wide: true },
            { key: "active", header: "Last active", sort: (member) => moment(member.last_used_at), cell: (member) => ago(member.last_used_at), mono: true, align: "right", wide: true },
          ]}
        />
        {workspace.other_usage.length > 0 ? (
          <p className="mt-3 text-[13px] text-muted-foreground">
            Also charged here:{" "}
            {workspace.other_usage
              .map((row) => `${row.kind === "key" ? `${keyLabels.get(row.id) ?? row.id} (API key)` : "a former member"}, ${usd(row.credits / creditsPerUsd)} over ${count(row.jobs)} ${row.jobs === 1 ? "job" : "jobs"}`)
              .join("; ")}
            .
          </p>
        ) : null}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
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
      </div>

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
            { key: "cost", header: "Network cost", sort: (entry) => Number(entry.wholesale.amount), cell: (entry) => usd(entry.wholesale.amount, 4), mono: true, align: "right", wide: true },
            { key: "credits", header: "Charged", sort: (entry) => entry.credits, cell: (entry) => usd(entry.credits / creditsPerUsd), mono: true, align: "right" },
            { key: "when", header: "When", sort: (entry) => moment(entry.created_at), cell: (entry) => <When at={entry.created_at} />, mono: true, align: "right" },
          ]}
        />
      </Panel>

      <Sheet
        open={suspending}
        onOpenChange={setSuspending}
        title={`Suspend ${workspace.name}?`}
        description="Its allocation is paused: nobody can make anything in it and its API keys stop working, until you resume it. Its members can still sign in and use their own accounts."
      >
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setSuspending(false)}>Cancel</Button>
          <Button variant="destructive" className="flex-1" onClick={() => { setSuspending(false); void run("status", () => setStatus("paused")); }}>Suspend</Button>
        </div>
      </Sheet>

      <PlanChangeSheet choice={choosing} name={workspace.name} kind="workspace" current={plans.find((plan) => plan.id === workspace.plan_id)?.name ?? null} busy={busy !== null} creditsPerUsd={creditsPerUsd} onClose={() => setChoosing(null)} onConfirm={(planId) => { setChoosing(null); void run("plan", () => assignPlan(planId)); }} />

      <Sheet open={adding} onOpenChange={setAdding} title="Add money" description={`A one-off top-up of ${workspace.name}'s allocation, as a manual adjustment.`}>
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
