"use client";

import { OPERATOR_ROLE_COPY, type DataSource, type PersonApiKey, type Plan, type TeamOperator, type UsageEntry } from "@livepeer/api-client";
import { answered, Badge, Button, Chip, Popover, PopoverContent, PopoverTrigger, Sheet, cn, useOperationRefs } from "@livepeer/ui";
import { ArrowLeft } from "lucide-react";
import { useState, type ComponentType, type ReactNode } from "react";

import { UNCONFIRMED_ADDITION, type AddMoneyResult } from "../components/add-money";
import { ago, count, day, label, moment, usd } from "../components/format";
import { PlanChangeSheet, type PlanChoice } from "../components/plan-change";
import { ConsolePage, GapNote, ModelName, Panel, Stat, Status } from "../components/parts";
import { SearchField } from "../components/search-field";
import { Table, type Column } from "../components/table";
import { When } from "../components/when";
import { useOperatorCan } from "../shell/role";
import { NamesNote, type PeopleNames, type SignInConsole } from "../components/names-note";
import { usePeopleInvitations, type PeopleInvitationsProps } from "./people-invitations";
import { PeopleKeys } from "./people-keys";
import { joined } from "./team";

type LinkType = ComponentType<{ href: string; className?: string; children: ReactNode }>;

/** One row of the users view: the engine's actor joined with the provider's budget and plan. */
export interface UserRow {
  id: string;
  name: string;
  email: string | null;
  role: "user" | "operator";
  status: string;
  plan: string | null;
  budget: number | null;
  spent: number | null;
  remaining: number | null;
  lastSeen: string | null;
  /** Made by an owner's backend, so they never sign in here. */
  madeByBackend?: boolean;
  /** Where everyone works in a workspace, the ones they share with others. Their own is taken as read. */
  workspaces?: Array<{ id: string; name: string }>;
  /** Whether they are on the team too, and pay for a workspace of their own. */
  teammate?: boolean;
}

export interface UsersViewProps {
  users: UserRow[];
  /** Whether everyone works in a workspace. What is left to spend is then on Workspaces, and not here. */
  byWorkspace?: boolean;
  /** What the list was searched for, or empty. */
  search: string;
  /** The most one page shows. */
  shownAtMost: number;
  names: PeopleNames;
  /** Where an owner changes what sign-in allows. Null when sign-in isn't Keycloak. */
  signIn?: SignInConsole | null;
  /** True while a search is being answered. */
  searching?: boolean;
  /** Asks for the list searched for something else. Without it the search is a plain form. */
  onSearch?: (query: string) => void;
  /** Engine accounts, not revoked, that no one who signs in owns. They're listed by their keys, not here. */
  unlinkedAccounts: number;
  Link: LinkType;
  sources: ReadonlyArray<{ name: string; source: DataSource }>;
  /** The links that let new people make an account, and how to make and withdraw one. */
  invitations: Omit<PeopleInvitationsProps, "Link">;
}

/** How someone stands, where the list has room to say it of everyone. */
const STANDING: ReadonlyArray<Column<UserRow>> = [
  { key: "status", header: "Status", sort: (user) => user.status, cell: (user) => <Status value={user.status} /> },
  { key: "signin", header: "Signs in", sort: (user) => (user.madeByBackend ? "No" : "Yes"), cell: (user) => <span className="text-muted-foreground">{user.madeByBackend ? "No" : "Yes"}</span>, wide: true },
];

/** What someone has spent, wherever they spent it. */
const SPENT: Column<UserRow> = { key: "spent", header: "Spent", sort: (user) => user.spent, cell: (user) => (user.spent === null ? "—" : usd(user.spent)), mono: true, align: "right" };

/** What someone has to spend, where it is theirs and not a workspace's. */
const MONEY: ReadonlyArray<Column<UserRow>> = [
  { key: "plan", header: "Plan", sort: (user) => user.plan, cell: (user) => user.plan ?? "—", wide: true },
  { key: "budget", header: "Budget", sort: (user) => user.budget, cell: (user) => (user.budget === null ? "—" : usd(user.budget)), mono: true, align: "right", wide: true },
  SPENT,
  { key: "left", header: "Remaining", sort: (user) => user.remaining, cell: (user) => (user.remaining === null ? "—" : usd(user.remaining)), mono: true, align: "right" },
];

export function UsersView({ users, byWorkspace = false, search, shownAtMost, names, signIn = null, searching = false, onSearch, unlinkedAccounts, Link, sources, invitations }: UsersViewProps) {
  const invite = usePeopleInvitations({ ...invitations, Link });
  return (
    <ConsolePage title="Customers" description="Everyone this instance serves: people who signed up here, and those your own backend made." sources={sources} actions={invite.action}>
      <div className="mb-4"><SearchField label="Search customers" search={search} placeholder={names === "provider" || names === "sign-in" ? "Search by name, email or id" : "Search by id"} searching={searching} onSearch={onSearch} /></div>
      <NamesNote names={names} signIn={signIn} />
      <div aria-busy={searching} className={cn("transition-opacity duration-200", searching && "opacity-60")}>
        <Table
          caption="Customers"
          rows={users}
          rowKey={(user) => user.id}
          empty={search ? `Nobody matches “${search}”.` : "No customers yet. They appear here when they sign up, or when your backend makes them."}
          columns={[
            { key: "name", header: "Customer", sort: (user) => user.name, cell: (user) => <><Link href={`/console/customers/${encodeURIComponent(user.id)}`} className="whitespace-nowrap font-medium text-foreground underline-offset-2 hover:underline">{user.name}</Link>{user.teammate ? <Badge className="ml-2">On your team</Badge> : null}{byWorkspace && user.status !== "active" ? <Badge tone={user.status === "paused" ? "warn" : "neutral"} className="ml-2">{user.status === "paused" ? "Suspended" : label(user.status)}</Badge> : null}</> },
            { key: "email", header: "Email", sort: (user) => user.email, cell: (user) => <span className="whitespace-nowrap text-muted-foreground">{user.email ?? "—"}</span>, wide: true },
            ...(byWorkspace ? [] : STANDING),
            ...(byWorkspace ? [{ key: "workspaces", header: "Workspaces", sort: (user: UserRow) => user.workspaces?.length ?? 0, cell: (user: UserRow) => <WorkspacesOf person={user} Link={Link} />, wide: true }, SPENT] : []),
            ...(byWorkspace ? [] : MONEY),
            { key: "seen", header: "Last seen", sort: (user) => moment(user.lastSeen), cell: (user) => ago(user.lastSeen), mono: true, align: "right", wide: true },
          ]}
        />
      </div>
      {users.length >= shownAtMost ? <GapNote className="mt-4">Showing the first {shownAtMost}. Search to find anyone else.</GapNote> : null}
      {unlinkedAccounts > 0 && !search ? (
        <GapNote className="mt-4">
          {unlinkedAccounts === 1 ? "1 engine account isn't" : `${unlinkedAccounts} engine accounts aren't`} linked to anyone who signs in: made on the engine directly, for a
          service, a test or another app. They're on{" "}
          <Link href="/console/system#engine-keys" className="text-foreground underline underline-offset-2">System</Link>, by account.
        </GapNote>
      ) : null}
      {invite.panel}
    </ConsolePage>
  );
}

/** The workspaces someone shares, on one line: the first by name, and how many more, which opens to all of them. */
function WorkspacesOf({ person, Link }: { person: UserRow; Link: LinkType }) {
  const all = person.workspaces ?? [];
  const [first, ...more] = all;
  if (!first) return <span className="text-muted-foreground">—</span>;
  const href = (id: string) => `/console/workspaces/${encodeURIComponent(id)}`;
  return (
    <span className="flex items-center gap-2 whitespace-nowrap">
      <Link href={href(first.id)} className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">{first.name}</Link>
      {more.length > 0 ? (
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" aria-label={`All ${all.length} of ${person.name}’s workspaces`} className="h-6 rounded-full bg-muted px-2 text-caption tabular-nums text-muted-foreground outline-none transition-colors hover:bg-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring">+{more.length}</button>
          </PopoverTrigger>
          <PopoverContent className="min-w-[180px]">
            {all.map(({ id, name }) => (
              <Link key={id} href={href(id)} className="block rounded-field px-2.5 py-1.5 text-[13px] transition-colors hover:bg-hover">{name}</Link>
            ))}
          </PopoverContent>
        </Popover>
      ) : null}
    </span>
  );
}

export interface UserDetailProps {
  user: UserRow;
  plans: Plan[];
  plansSupported: boolean;
  usage: UsageEntry[];
  keys: Array<{ id: string; label: string; created: string; revoked: boolean }>;
  /** The API keys this person made on the Developers page. */
  apiKeys: PersonApiKey[];
  revokeApiKey: (id: string) => Promise<PersonApiKey | null>;
  /** The workspaces the person belongs to, with their role in each. They hold the money, so with any the page shows none. */
  workspaces: Array<{ id: string; name: string; role: string; status: string }>;
  Link: LinkType;
  setStatus: (status: "active" | "paused") => Promise<void>;
  /** The person's role on the team that runs the instance, or null for the many who aren't on it. */
  team: TeamOperator | null;
  assignPlan: (planId: string | null) => Promise<void>;
  /** Whether the instance sells plans and credits. Where its owner pays, a person has only a budget. */
  selling: boolean;
  /** The list the page was opened from. */
  back: { href: string; label: string };
  topUp: (amountUsd: number, operationRef: string) => Promise<AddMoneyResult>;
  sources: ReadonlyArray<{ name: string; source: DataSource }>;
}

const TOP_UPS = [10, 25, 50, 100];

export function UserDetailView({ user, plans, plansSupported, usage, keys, apiKeys, revokeApiKey, workspaces, Link, setStatus, team, assignPlan, topUp, selling, back, sources }: UserDetailProps) {
  const can = useOperatorCan();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [suspending, setSuspending] = useState(false);
  const [adding, setAdding] = useState(false);
  const refs = useOperationRefs();
  const [amount, setAmount] = useState(25);
  // A plan changes what someone is billed, so picking one asks before it saves.
  const [choosing, setChoosing] = useState<PlanChoice>(null);
  const paused = user.status === "paused";
  // What they spend, and from what, is on each workspace's own page.
  const pays = workspaces.length === 0;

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
      title={user.name}
      detail={user.email ?? user.id}
      sources={sources}
      actions={
        <>
          {can("adjust_account") && pays ? <Button size="sm" onClick={() => setAdding(true)}>{selling ? "Add credit" : "Add to budget"}</Button> : null}
          {can("suspend_account") ? (
            <Button size="sm" variant={paused ? "primary" : "outline"} disabled={busy !== null} onClick={() => (paused ? run("status", () => setStatus("active")) : setSuspending(true))}>
              {paused ? "Resume" : "Suspend"}
            </Button>
          ) : null}
        </>
      }
    >
      <Link href={back.href} className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" />{back.label}
      </Link>
      {error ? <p role="alert" className="mb-4 text-[13px] text-destructive">{error}</p> : null}

      {!pays && paused ? <GapNote className="mb-6">Suspended. They can sign in and run nothing, in any workspace, until you resume them.</GapNote> : null}
      {pays ? <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Budget" value={user.budget === null ? "—" : usd(user.budget)} hint={selling ? "credit granted" : "given so far"} />
        <Stat label="Spent" value={user.spent === null ? "—" : usd(user.spent)} />
        <Stat label="Remaining" value={user.remaining === null ? "—" : usd(user.remaining)} tone={user.remaining !== null && user.remaining <= 0 ? "negative" : undefined} />
        <Stat label="Status" value={<Status value={user.status} />} hint={`last seen ${ago(user.lastSeen)}`} />
      </div> : null}

      {selling && pays ? <Panel title="Plan" description={plansSupported ? "Assigning a plan takes effect on their next billing period." : undefined}>
        {plansSupported ? (
          <div className="flex flex-wrap gap-1.5 rounded-card border border-hairline bg-card p-3">
            <Chip selected={user.plan === null} aria-pressed={user.plan === null} disabled={busy !== null || !can("adjust_account")} onClick={() => user.plan !== null && setChoosing("none")}>No plan</Chip>
            {plans.map((plan) => (
              <Chip key={plan.id} selected={user.plan === plan.name} aria-pressed={user.plan === plan.name} disabled={busy !== null || !can("adjust_account")} onClick={() => user.plan !== plan.name && setChoosing(plan)}>
                {plan.name}
              </Chip>
            ))}
          </div>
        ) : (
          <GapNote>The connected provider doesn't support plans. They pay for what they use from their balance.</GapNote>
        )}
      </Panel> : null}

      {!pays ? (
        <Panel title="Workspaces">
          <Table
            caption="Workspaces"
            rows={workspaces}
            rowKey={(workspace) => workspace.id}
            empty="This person belongs to no workspace."
            columns={[
              { key: "name", header: "Workspace", sort: (workspace) => workspace.name, cell: (workspace) => <Link href={`/console/workspaces/${encodeURIComponent(workspace.id)}`} className="font-medium text-foreground underline-offset-2 hover:underline">{workspace.name}</Link> },
              { key: "role", header: "Role", sort: (workspace) => workspace.role, cell: (workspace) => <span className="capitalize">{workspace.role}</span> },
              { key: "status", header: "Status", sort: (workspace) => workspace.status, cell: (workspace) => <Status value={workspace.status} /> },
            ]}
          />
        </Panel>
      ) : null}

      {/* A membership like the ones above, and shown only for the few who have it: most people here are not on the team. */}
      {team ? (
        <Panel
          title="Team"
          description="This person helps run the instance."
          actions={<Link href="/console/team" className="shrink-0 text-[13px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">{can("manage_team") ? "Manage on Team" : "See the team"}</Link>}
        >
          <div className="flex flex-col gap-1 rounded-card border border-hairline bg-card px-4 py-3 text-[13px] sm:flex-row sm:items-baseline sm:gap-4">
            <p className="w-[88px] shrink-0 font-medium">{OPERATOR_ROLE_COPY[team.role].name}</p>
            <p className="min-w-0 flex-1 text-muted-foreground">{OPERATOR_ROLE_COPY[team.role].can}</p>
            <p className="shrink-0 text-[12px] text-muted-foreground sm:text-right">{joined(team)}, {day(team.since)}</p>
          </div>
        </Panel>
      ) : null}

      <PeopleKeys
        keys={apiKeys.map((key) => ({ ...key, person: user.name }))}
        revoke={revokeApiKey}
        title="API keys"
        description={pays ? "Made by this person. Each calls this instance as them and spends their budget." : "Made by this person. Each spends from the workspace it was made in."}
        empty="This person has made no API keys."
      />

      {pays ? <>
      <Panel title="Engine keys" description="The keys the engine holds for this account. The instance issues one at sign-in.">
        <Table
          caption="Engine keys"
          rows={keys}
          rowKey={(key) => key.id}
          empty="This account has no engine keys."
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
          empty="No usage yet."
          columns={[
            { key: "app", header: "Model", sort: (entry) => label(entry.app), cell: (entry) => <ModelName app={entry.app} /> },
            { key: "status", header: "Status", sort: (entry) => entry.status, cell: (entry) => <Status value={entry.status} /> },
            { key: "cost", header: selling ? "Network cost" : "Cost", sort: (entry) => Number(entry.wholesale.amount), cell: (entry) => usd(entry.wholesale.amount, 4), mono: true, align: "right", wide: selling },
            ...(selling ? [{ key: "credits", header: "Credits", sort: (entry: UsageEntry) => entry.credits, cell: (entry: UsageEntry) => count(entry.credits), mono: true, align: "right" as const }] : []),
            { key: "when", header: "When", sort: (entry) => moment(entry.created_at), cell: (entry) => <When at={entry.created_at} />, mono: true, align: "right" },
          ]}
        />
      </Panel>
      </> : null}

      <Sheet open={suspending} onOpenChange={setSuspending} title={`Suspend ${user.name}?`} description="Their budget is paused: they can sign in but can't run anything until you resume them.">
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setSuspending(false)}>Cancel</Button>
          <Button variant="destructive" className="flex-1" onClick={() => { setSuspending(false); void run("status", () => setStatus("paused")); }}>Suspend</Button>
        </div>
      </Sheet>

      <PlanChangeSheet choice={choosing} name={user.name} kind="person" current={user.plan} busy={busy !== null} onClose={() => setChoosing(null)} onConfirm={(planId) => { setChoosing(null); void run("plan", () => assignPlan(planId)); }} />

      <Sheet open={adding} onOpenChange={setAdding} title={selling ? "Add credit" : "Add to budget"} description={`A one-off addition to what ${user.name} may spend, set aside from your funding.`}>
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
