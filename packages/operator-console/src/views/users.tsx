"use client";

import { OPERATOR_ROLE_COPY, type DataSource, type PersonApiKey, type Plan, type TeamOperator, type UsageEntry } from "@livepeer/api-client";
import { Button, Chip, Input, Sheet, cn, useOperationRefs } from "@livepeer/ui";
import { ArrowLeft, Search, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";

import { UNCONFIRMED_ADDITION, type AddMoneyResult } from "../components/add-money";
import { ago, count, day, label, usd } from "../components/format";
import { PlanChangeSheet, type PlanChoice } from "../components/plan-change";
import { ConsolePage, GapNote, Panel, Stat, Status } from "../components/parts";
import { Table } from "../components/table";
import { When } from "../components/when";
import { useOperatorCan, useOperatorRole } from "../shell/role";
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
}

/** Where the people's names and emails came from, and if they couldn't be read, why. */
export type PeopleNames = "provider" | "sign-in" | "not_allowed" | "unavailable" | "none";

export interface UsersViewProps {
  users: UserRow[];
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

/** How long after the last keystroke a search is sent. */
const SEARCH_AFTER_MS = 300;
/** The most of what is typed that is searched for. */
const SEARCH_MAX = 100;

/**
 * The list's search: it searches as it is typed, a moment after the typing stops, and at once on Enter. Without
 * `onSearch` it is a plain form that loads the page again with `?q=`, which works before any script has loaded.
 */
function SearchField({ search, placeholder, searching, onSearch }: { search: string; placeholder: string; searching: boolean; onSearch?: ((query: string) => void) | undefined }) {
  const [value, setValue] = useState(search);
  const sent = useRef(search);
  const field = useRef<HTMLInputElement>(null);
  const send = (typed: string): void => {
    const query = typed.trim().slice(0, SEARCH_MAX);
    if (!onSearch || query === sent.current) return;
    sent.current = query;
    onSearch(query);
  };
  const sending = useRef(send);
  sending.current = send;
  useEffect(() => {
    const timer = setTimeout(() => sending.current(value), SEARCH_AFTER_MS);
    return () => clearTimeout(timer);
  }, [value]);
  // The page was reached another way, such as with Back: the field shows what the list was searched for.
  useEffect(() => {
    if (searching || search === sent.current) return;
    sent.current = search;
    setValue(search);
  }, [search, searching]);
  return (
    <form
      method="get"
      role="search"
      className="relative mb-4 max-w-md"
      onSubmit={
        onSearch
          ? (event) => {
              event.preventDefault();
              send(value);
            }
          : undefined
      }
    >
      <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
      <Input ref={field} name="q" type="search" value={value} onChange={(event) => setValue(event.target.value)} placeholder={placeholder} aria-label="Search customers" autoComplete="off" maxLength={SEARCH_MAX} className="h-9 px-9 text-[13px] [&::-webkit-search-cancel-button]:hidden" />
      {value ? (
        <button
          type="button"
          aria-label="Clear the search"
          className="absolute right-1.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-subtle-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
          onClick={() => {
            setValue("");
            send("");
            field.current?.focus();
          }}
        >
          <X aria-hidden className="size-3.5" />
        </button>
      ) : null}
    </form>
  );
}

/** Where people sign in, for an owner who has to change something there. */
export interface SignInConsole {
  /** The realm people sign in to, and this instance's client in it. */
  realm: string;
  clientId: string;
  /** Keycloak's own console, at that realm's clients. */
  url: string;
}

/**
 * Said when sign-in won't let the instance read people. It needs someone to act, so it is a line of its own with
 * the way to fix it, for an owner. Anyone else is told who can.
 */
function NamesRefused({ signIn }: { signIn: SignInConsole | null }) {
  const owner = useOperatorRole() === "owner";
  const [open, setOpen] = useState(false);
  return (
    <>
      <div role="status" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-hairline bg-card px-4 py-2.5 text-[13px] leading-[18px]">
        <TriangleAlert aria-hidden className="size-4 shrink-0 text-destructive" />
        <p className="min-w-0 flex-1 basis-[28ch]">
          Names and emails aren’t showing, because Keycloak hasn’t let this instance read them.{owner ? "" : " An owner can fix this."}
        </p>
        {owner ? <Button size="sm" variant="outline" onClick={() => setOpen(true)}>How to fix</Button> : null}
      </div>
      <Sheet open={open} onOpenChange={setOpen} title="Let this instance read names and emails" description={`Three changes in Keycloak’s console${signIn ? `, in the ${signIn.realm} realm` : ""}. Open Clients, then ${signIn ? signIn.clientId : "this instance’s client"}.`}>
        <ol className="mt-4 flex list-decimal flex-col gap-3 pl-5 text-[13px] leading-[19px] marker:text-subtle-foreground">
          <li><span className="font-medium">Settings.</span> Under Capability config, tick Service account roles, and save. A tab of that name appears.</li>
          <li><span className="font-medium">Service account roles.</span> Assign role, choose Client roles, search for <span className="font-mono text-[12px]">view-users</span>, tick it and assign.</li>
          <li><span className="font-medium">Client scopes.</span> Add client scope, tick <span className="font-mono text-[12px]">kc-admin-api</span>, and add it as Optional.</li>
        </ol>
        <p className="mt-4 text-[13px] leading-[19px] text-muted-foreground">Then reload this page. The instance can read people after that and change nothing.</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>Close</Button>
          {signIn ? (
            <Button asChild variant="primary">
              <a href={signIn.url} target="_blank" rel="noreferrer">Open Keycloak</a>
            </Button>
          ) : null}
        </div>
      </Sheet>
    </>
  );
}

export function UsersView({ users, search, shownAtMost, names, signIn = null, searching = false, onSearch, unlinkedAccounts, Link, sources, invitations }: UsersViewProps) {
  const invite = usePeopleInvitations({ ...invitations, Link });
  return (
    <ConsolePage title="Customers" description="Everyone this instance serves: people who signed up here, and those your own backend made." sources={sources} actions={invite.action}>
      <SearchField search={search} placeholder={names === "provider" || names === "sign-in" ? "Search by name, email or id" : "Search by id"} searching={searching} onSearch={onSearch} />
      {names === "not_allowed" ? <NamesRefused signIn={signIn} /> : null}
      {names === "unavailable" ? <GapNote>Names and emails come from sign-in, and Keycloak didn’t answer just now, so people are listed by id.</GapNote> : null}
      <div aria-busy={searching} className={cn("transition-opacity duration-200", searching && "opacity-60")}>
        <Table
          caption="Customers"
          rows={users}
          rowKey={(user) => user.id}
          empty={search ? `Nobody matches “${search}”.` : "No customers yet. They appear here when they sign up, or when your backend makes them."}
          columns={[
            { key: "name", header: "Customer", cell: (user) => <Link href={`/admin/customers/${encodeURIComponent(user.id)}`} className="whitespace-nowrap font-medium text-foreground underline-offset-2 hover:underline">{user.name}</Link> },
            { key: "email", header: "Email", cell: (user) => <span className="whitespace-nowrap text-muted-foreground">{user.email ?? "—"}</span>, wide: true },
            { key: "status", header: "Status", cell: (user) => <Status value={user.status} /> },
            { key: "signin", header: "Signs in", cell: (user) => <span className="text-muted-foreground">{user.madeByBackend ? "No" : "Yes"}</span>, wide: true },
            { key: "plan", header: "Plan", cell: (user) => user.plan ?? "—", wide: true },
            { key: "budget", header: "Budget", cell: (user) => (user.budget === null ? "—" : usd(user.budget)), mono: true, align: "right", wide: true },
            { key: "spent", header: "Spent", cell: (user) => (user.spent === null ? "—" : usd(user.spent)), mono: true, align: "right" },
            { key: "left", header: "Remaining", cell: (user) => (user.remaining === null ? "—" : usd(user.remaining)), mono: true, align: "right" },
            { key: "seen", header: "Last seen", cell: (user) => ago(user.lastSeen), mono: true, align: "right", wide: true },
          ]}
        />
      </div>
      {users.length >= shownAtMost ? <GapNote className="mt-4">Showing the first {shownAtMost}. Search to find anyone else.</GapNote> : null}
      {unlinkedAccounts > 0 && !search ? (
        <GapNote className="mt-4">
          {unlinkedAccounts === 1 ? "1 engine account isn't" : `${unlinkedAccounts} engine accounts aren't`} linked to anyone who signs in: made on the engine directly, for a
          service, a test or another app. They're on{" "}
          <Link href="/admin/keys?whose=everyone" className="text-foreground underline underline-offset-2">Keys</Link>, by account.
        </GapNote>
      ) : null}
      {invite.panel}
    </ConsolePage>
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
  /** The workspaces the person belongs to, with their role in each. */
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

  const run = async (name: string, action: () => Promise<void>) => {
    setBusy(name);
    setError(null);
    try {
      await action();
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
    const result = await topUp(amount, refs.of(what)).catch((): AddMoneyResult => ({ ok: false, error: UNCONFIRMED_ADDITION }));
    if (result.ok) refs.done(what);
    else setError(result.error);
    setBusy(null);
  };

  return (
    <ConsolePage
      title={user.name}
      description={user.email ?? user.id}
      sources={sources}
      actions={
        <>
          {can("adjust_account") ? <Button size="sm" onClick={() => setAdding(true)}>{selling ? "Add credit" : "Add to budget"}</Button> : null}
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

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Budget" value={user.budget === null ? "—" : usd(user.budget)} hint={selling ? "credit granted" : "given so far"} />
        <Stat label="Spent" value={user.spent === null ? "—" : usd(user.spent)} />
        <Stat label="Remaining" value={user.remaining === null ? "—" : usd(user.remaining)} tone={user.remaining !== null && user.remaining <= 0 ? "negative" : undefined} />
        <Stat label="Status" value={<Status value={user.status} />} hint={`last seen ${ago(user.lastSeen)}`} />
      </div>

      {selling ? <Panel title="Plan" description={plansSupported ? "Assigning a plan takes effect on their next billing period." : undefined}>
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

      {workspaces.length > 0 ? (
        <Panel title="Workspaces" description="Shared accounts this person belongs to. Suspending the person stops them in all of them.">
          <Table
            caption="Workspaces"
            rows={workspaces}
            rowKey={(workspace) => workspace.id}
            empty="This person belongs to no workspace."
            columns={[
              { key: "name", header: "Workspace", cell: (workspace) => <Link href={`/admin/workspaces/${encodeURIComponent(workspace.id)}`} className="font-medium text-foreground underline-offset-2 hover:underline">{workspace.name}</Link> },
              { key: "role", header: "Role", cell: (workspace) => <span className="capitalize">{workspace.role}</span> },
              { key: "status", header: "Status", cell: (workspace) => <Status value={workspace.status} /> },
            ]}
          />
        </Panel>
      ) : null}

      {/* A membership like the ones above, and shown only for the few who have it: most people here are not on the team. */}
      {team ? (
        <Panel
          title="Team"
          description="This person helps run the instance."
          actions={<Link href="/admin/team" className="shrink-0 text-[13px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">{can("manage_team") ? "Manage on Team" : "See the team"}</Link>}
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
        description="Made by this person. Each calls this instance as them and spends their budget."
        empty="This person has made no API keys."
      />

      <Panel title="Engine keys" description="The keys the engine holds for this account. The instance issues one at sign-in.">
        <Table
          caption="Engine keys"
          rows={keys}
          rowKey={(key) => key.id}
          empty="This account has no engine keys."
          columns={[
            { key: "label", header: "Key", cell: (key) => key.label || key.id },
            { key: "state", header: "Status", cell: (key) => <Status value={key.revoked ? "revoked" : "active"} /> },
            { key: "created", header: "Created", cell: (key) => <When at={key.created} />, mono: true, align: "right" },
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
            { key: "app", header: "Model or service", cell: (entry) => label(entry.app) },
            { key: "status", header: "Status", cell: (entry) => <Status value={entry.status} /> },
            { key: "cost", header: selling ? "Network cost" : "Cost", cell: (entry) => usd(entry.wholesale.amount, 4), mono: true, align: "right", wide: selling },
            ...(selling ? [{ key: "credits", header: "Credits", cell: (entry: UsageEntry) => count(entry.credits), mono: true, align: "right" as const }] : []),
            { key: "when", header: "When", cell: (entry) => <When at={entry.created_at} />, mono: true, align: "right" },
          ]}
        />
      </Panel>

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
