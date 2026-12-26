"use client";

import { OPERATOR_ROLES, OPERATOR_ROLE_COPY, type NewOperatorInvitation, type OperatorInvitation, type OperatorRole, type OperatorTeam, type TeamOperator } from "@livepeer/api-client";
import { Badge, Button, Sheet, cn } from "@livepeer/ui";
import { Check, Copy, Link2, Plus } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { Entry, EntryList, Facts, Mark } from "../components/entry-list";
import { day, usd } from "../components/format";
import { ConsolePage, Panel } from "../components/parts";
import { Expiring, When } from "../components/when";
import { initials } from "../shell/account-menu";
import { useOperatorCan } from "../shell/role";
import { NamesNote, type PeopleNames, type SignInConsole } from "../components/names-note";
import { usePeopleInvitations, type PeopleInvitationsProps } from "./people-invitations";

type Changed = { ok: true; team: OperatorTeam } | { ok: false; error: string };

/** Someone invited to use the instance and not to run it: their place on the team is "None". */
export interface TeamPerson {
  id: string;
  name: string;
  email: string | null;
  status: string;
  spent: number | null;
  remaining: number | null;
}

export interface TeamViewProps {
  team: OperatorTeam;
  /**
   * Everyone else who belongs, where the owner pays and nobody is a customer, and how more are let in. Left
   * out on an instance that sells, whose other people are on Customers.
   */
  people?: { rows: TeamPerson[]; budgets: Readonly<Record<string, TeamPerson>>; invitations: Omit<PeopleInvitationsProps, "Link">; names: PeopleNames; /** As on Customers. */ signIn: SignInConsole | null };
  /** The agents on the team, listed under its people. */
  agents: ReactNode;
  /** Each name opens that person's page, with their budget and what they used. */
  Link: PeopleInvitationsProps["Link"];
  /** The signed-in operator's id. */
  me: string;
  /** The instance's public address, which an invitation's link starts with. Blank to use the address the console is open at. */
  origin: string;
  invite: (role: OperatorRole) => Promise<{ ok: true; invitation: NewOperatorInvitation; team: OperatorTeam } | { ok: false; error: string }>;
  revokeInvitation: (id: string) => Promise<Changed>;
  setRole: (userId: string, role: OperatorRole) => Promise<Changed>;
  /** Taking yourself off answers with `left`: there is no team to show someone who is no longer on it. */
  remove: (userId: string) => Promise<Changed | { ok: true; left: true }>;
  /** Where someone who has just left goes. */
  onLeft: () => void;
}

/** One line of the list: someone who runs the instance, or someone who only uses it. */
interface Row {
  id: string;
  name: string;
  email: string | null;
  operator: TeamOperator | null;
  budget: TeamPerson | null;
}

const money = (amount: number | null | undefined): string => (amount === null || amount === undefined ? "—" : usd(amount));
const refused = () => Promise.resolve({ ok: false as const, error: "This instance invites people from Customers." });
const NO_INVITATIONS: PeopleInvitationsProps = { invitations: [], signUp: "closed", origin: "", create: refused, revoke: refused, Link: () => null };

const pageOf = (id: string): string => `/console/team/${encodeURIComponent(id)}`;

/** The end of someone's line: their role, and what is left of their budget where the owner pays for everyone. */
function Standing({ role, left }: { role: OperatorRole | null; left: number | null | undefined }) {
  return (
    <>
      {role ? <span className="block">{OPERATOR_ROLE_COPY[role].name}</span> : null}
      {left === undefined || left === null ? null : <span className={cn("block font-mono text-[12px]", role && "text-subtle-foreground")}>{usd(left)} left</span>}
    </>
  );
}

/** How someone came to be on the team, in a few words. */
export function joined(operator: Pick<TeamOperator, "via" | "added_by">): string {
  if (operator.via === "provider") return "From your identity provider";
  if (operator.via === "setup") return "First owner, from setup";
  const by = operator.added_by ?? "a former owner";
  return operator.via === "invitation" ? `Invited by ${by}` : `Added by ${by}`;
}

/** The same after a date: "Dec 26, invited by Sam". */
const came = (operator: TeamOperator): string => (operator.via === "setup" ? "as the first owner" : joined(operator).replace(/^./, (first) => first.toLowerCase()));

/** What someone invited may do: run the instance in a role, or only use it. */
type Place = OperatorRole | "none";
/** Each in a line, to be read against the others. The whole of what a member may do is on their own page. */
const PLACES: Record<Place, { name: string; line: string }> = {
  none: { name: "None", line: "Uses the instance, and sees only what's theirs." },
  owner: { name: OPERATOR_ROLE_COPY.owner.name, line: OPERATOR_ROLE_COPY.owner.can },
  member: { name: OPERATOR_ROLE_COPY.member.name, line: "Runs the day to day: people, top-ups, jobs and reports." },
  viewer: { name: OPERATOR_ROLE_COPY.viewer.name, line: OPERATOR_ROLE_COPY.viewer.can },
};

/** Every role with what it can do, so they can be compared before one is chosen. */
function RolePicker<T extends Place>({ value, current, options, onChange }: { value: T; /** The role they have now, when it is being changed. */ current?: T; options: readonly T[]; onChange: (role: T) => void }) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label="Role" className="divide-y divide-hairline overflow-hidden rounded-card border border-hairline">
      {options.map((place) => (
        <label key={place} className="flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-hover has-[:focus-visible]:bg-hover">
          <input type="radio" name={name} value={place} checked={place === value} onChange={() => onChange(place)} className="sr-only" />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2 text-[13px] font-medium leading-[18px]">{PLACES[place].name}{place === current ? <Badge>Current</Badge> : null}</span>
            <span className="mt-0.5 block text-[12px] leading-4 text-muted-foreground">{PLACES[place].line}</span>
          </span>
          <Check aria-hidden className={cn("size-4 shrink-0 transition-opacity duration-150", place === value ? "opacity-100" : "opacity-0")} />
        </label>
      ))}
    </div>
  );
}

/** The people who run this instance. Owners invite, change roles and remove; everyone else sees who is here and can leave. */
export function TeamView({ team: initial, people, agents, Link, me, origin, invite, revokeInvitation, setRole, remove, onLeft }: TeamViewProps) {
  const [team, setTeam] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviting, setInviting] = useState<{ role: Place; made: NewOperatorInvitation | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const [managing, setManaging] = useState<{ operator: TeamOperator; role: OperatorRole; step: "person" | "role" | "remove" } | null>(null);
  const [revoking, setRevoking] = useState<OperatorInvitation | null>(null);
  const owner = team.role === "owner";
  // Only an owner gives a role. Where the team also has people with none, whoever may invite people invites those.
  const invitesPeople = useOperatorCan()("invite_people") && people !== undefined;
  const places: Place[] = [...(invitesPeople ? (["none"] as const) : []), ...(owner ? OPERATOR_ROLES : [])];
  const letIn = usePeopleInvitations(people ? { ...people.invitations, Link } : NO_INVITATIONS, "Invitations without a role");
  const rows: Row[] = [
    ...team.operators.map((operator) => ({ id: operator.user_id, name: operator.name, email: operator.email, operator, budget: people?.budgets[operator.user_id] ?? null })),
    ...(people?.rows ?? []).filter((person) => !team.operators.some((operator) => operator.user_id === person.id)).map((person) => ({ id: person.id, name: person.name, email: person.email, operator: null, budget: person })),
  ];
  // Only read once a link exists, which is after a click, so the address is the browser's own.
  const link = inviting?.made ? `${origin || window.location.origin}${inviting.made.path}` : "";

  /** Runs a change and shows the team it answers with, or why nothing changed. */
  const run = async (change: () => Promise<Changed | { ok: true; left: true }>, done: () => void) => {
    setBusy(true);
    setError(null);
    try {
      const result = await change();
      if (!result.ok) return setError(result.error);
      if ("left" in result) return onLeft();
      setTeam(result.team);
      done();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "That change didn't apply.");
    } finally {
      setBusy(false);
    }
  };

  const startInviting = () => {
    const role = invitesPeople ? "none" : "member";
    if (role === "none") letIn.form.start();
    setInviting({ role, made: null });
  };

  const createInvitation = async () => {
    if (!inviting || inviting.role === "none") return;
    setBusy(true);
    setError(null);
    try {
      const result = await invite(inviting.role);
      if (!result.ok) return setError(result.error);
      setTeam(result.team);
      setInviting({ role: inviting.role, made: result.invitation });
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "The invitation wasn't made.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const closeInvite = () => {
    setInviting(null);
    letIn.form.close();
    setCopied(false);
    setError(null);
  };
  const closeManage = () => {
    setManaging(null);
    setError(null);
  };
  const managed = managing?.operator ?? null;
  const leaving = managed?.user_id === me;

  return (
    <ConsolePage
      title="Team"
      narrow
      actions={
        places.length > 0 ? <Button size="sm" variant="primary" onClick={startInviting}><Plus />Invite</Button> : null
      }
    >
      {people ? <NamesNote names={people.names} signIn={people.signIn} /> : null}
      <Panel title="People">
        <EntryList label="People">
          {rows.map((row) => {
            const line = { mark: initials(row.name), name: row.name, badge: row.id === me ? <Badge>You</Badge> : undefined, detail: row.email ?? (row.operator ? joined(row.operator) : "No email"), aside: <Standing role={row.operator?.role ?? null} left={people ? row.budget?.remaining : undefined} /> };
            const { operator } = row;
            // Someone with no role has nothing to manage here, so their line leads straight to their page.
            return operator ? <Entry key={row.id} {...line} onOpen={() => setManaging({ operator, role: operator.role, step: "person" })} /> : <Entry key={row.id} {...line} link={{ href: pageOf(row.id), Link }} />;
          })}
          {owner ? team.invitations.map((invitation) => <Entry key={invitation.id} mark={<Link2 />} name="Invitation link" detail={<Expiring at={invitation.expires_at} />} aside={OPERATOR_ROLE_COPY[invitation.role].name} onOpen={() => setRevoking(invitation)} />) : null}
        </EntryList>
      </Panel>

      {people ? letIn.list : null}

      {agents}

      <Sheet
        open={inviting !== null && (inviting.role !== "none" || letIn.form.open)}
        onOpenChange={(open) => !open && closeInvite()}
        title={inviting?.made || letIn.form.made ? "Copy the link now" : "Invite to the team"}
        description={inviting?.made || letIn.form.made ? "It's shown once. Send it to whoever you're inviting." : "You'll get a link to send. They sign in, or make an account, and join."}
      >
        {inviting?.made ? (
          <div className="flex flex-col gap-3">
            <p className="break-all rounded-field bg-muted px-3 py-2.5 font-mono text-[12px]">{link}</p>
            <p className="text-caption text-muted-foreground">
              Anyone with it can join as {inviting.made.role === "owner" ? "an owner" : `a ${inviting.made.role}`} until it's used or expires on <When at={inviting.made.expires_at} />.
            </p>
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => void copy()}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy link"}</Button>
              <Button variant="primary" className="flex-1" onClick={closeInvite}>Done</Button>
            </div>
          </div>
        ) : inviting ? (
          <div className="flex flex-col gap-4">
            {letIn.form.made || places.length < 2 ? null : (
              <RolePicker
                value={inviting.role}
                options={places}
                onChange={(role) => {
                  if (role === "none") letIn.form.start();
                  setError(null);
                  setInviting({ role, made: null });
                }}
              />
            )}
            {inviting.role === "none" ? letIn.form.body : (
              <>
                {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
                <Button variant="primary" disabled={busy} onClick={() => void createInvitation()}>{busy ? "Making the link…" : "Make link"}</Button>
              </>
            )}
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={managing !== null}
        onOpenChange={(open) => !open && closeManage()}
        lead={managed ? <Mark>{initials(managed.name)}</Mark> : null}
        title={managing?.step === "remove" ? (leaving ? "Leave the team?" : `Remove ${managed?.name ?? ""}?`) : managing?.step === "role" ? `Change ${managed?.name ?? ""}’s role` : (managed?.name ?? "")}
        description={
          managing?.step === "person"
            ? (managed?.email ?? undefined)
            : managing?.step === "remove"
            ? leaving
              ? "You lose the console straight away, here and on your phone. Your account stays as it is."
              : "They lose the console straight away, on the web and on their phone. Their account stays as it is."
            : undefined
        }
      >
        {managing?.step === "person" && managed ? (
          <div className="flex flex-col gap-2">
            <Facts
              className="mb-3"
              facts={[
                [
                  "Role",
                  <span key="role">
                    {OPERATOR_ROLE_COPY[managed.role].name}
                    {/* The identity provider decides for its own people, so the console offers nothing for them. */}
                    {owner && !leaving && managed.via !== "provider" ? <button type="button" aria-label="Change role" className="-my-2 -mr-2 ml-1 rounded-full px-2 py-2 text-muted-foreground underline decoration-input underline-offset-4 outline-none transition-colors duration-150 hover:text-foreground focus-visible:text-foreground focus-visible:decoration-foreground" onClick={() => setManaging({ ...managing, step: "role" })}>Change</button> : null}
                  </span>,
                ],
                ["Joined", `${day(managed.since)}, ${came(managed)}`],
                ["Spent", people ? money(people.budgets[managed.user_id]?.spent) : null],
                ["Left", people ? money(people.budgets[managed.user_id]?.remaining) : null],
              ]}
              more={{ label: "Jobs and spending", href: pageOf(managed.user_id), Link }}
            />
            {managed.via !== "provider" && (owner || leaving) ? <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setManaging({ ...managing, step: "remove" })}>{leaving ? "Leave the team" : "Remove from the team"}</Button> : null}
          </div>
        ) : managing?.step === "remove" && managed ? (
          <div className="flex flex-col gap-3">
            {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
            <div className="flex gap-2">
              <Button className="flex-1" onClick={closeManage}>{leaving ? "Stay" : "Keep them"}</Button>
              <Button variant="destructive" className="flex-1" disabled={busy} onClick={() => void run(() => remove(managed.user_id), closeManage)}>
                {leaving ? (busy ? "Leaving…" : "Leave") : busy ? "Removing…" : "Remove"}
              </Button>
            </div>
          </div>
        ) : managing && managed ? (
          <div className="flex flex-col gap-4">
            <RolePicker value={managing.role} current={managed.role} options={OPERATOR_ROLES} onChange={(role) => setManaging({ ...managing, role })} />
            {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
            <Button variant="primary" disabled={busy || managing.role === managed.role} onClick={() => void run(() => setRole(managed.user_id, managing.role), closeManage)}>
              {busy ? "Saving…" : "Save role"}
            </Button>
          </div>
        ) : null}
      </Sheet>

      <Sheet open={revoking !== null} onOpenChange={(open) => !open && setRevoking(null)} title="Invitation link" description="It works once, and can’t be shown again. If it went astray, revoke it and invite again.">
        <div className="flex flex-col gap-3">
          {revoking ? <Facts facts={[["Role", OPERATOR_ROLE_COPY[revoking.role].name], ["Invited by", revoking.invited_by ?? "A former owner"], ["Expires", <When key="ends" at={revoking.expires_at} />]]} /> : null}
          {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => setRevoking(null)}>Keep it</Button>
            <Button variant="destructive" className="flex-1" disabled={busy} onClick={() => revoking && void run(() => revokeInvitation(revoking.id), () => setRevoking(null))}>Revoke</Button>
          </div>
        </div>
      </Sheet>
    </ConsolePage>
  );
}
