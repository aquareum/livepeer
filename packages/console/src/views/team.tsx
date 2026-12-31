"use client";

import { OPERATOR_ROLES, OPERATOR_ROLE_COPY, type OperatorInvitation, type OperatorRole, type HeldSignInMethod, type OperatorTeam, type TeamOperator } from "@livepeer/api-client";
import { signInMethodLabels } from "@livepeer/api-client/sign-in-methods";
import { answered, Badge, Button, MakesRoom, Sheet, cn, lift } from "@livepeer/ui";
import { Plus } from "lucide-react";
import { Suspense, use, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { Entry, EntryList, Facts, Mark } from "../components/entry-list";
import { day, usd } from "../components/format";
import { ConsolePage, Panel } from "../components/parts";
import { RolePicker, type Place } from "../components/role-picker";
import { useArrivals } from "../components/use-arrivals";
import { Ago, Expiring, When } from "../components/when";
import { initials } from "../shell/account-menu";
import { useOperatorCan } from "../shell/role";
import { NamesNote, type PeopleNames, type SignInConsole } from "../components/names-note";
import { InviteCard, type InviteCardProps } from "./invite-card";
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
  /** How each person on the team can sign in, by their id, which arrives after the page. Null for anyone but an owner, and where sign-in can't say. */
  methods: MethodsHeld | null;
  /** The agents on the team, listed under its people. */
  agents: ReactNode;
  /** Each name opens that person's page, with their budget and what they used. */
  Link: PeopleInvitationsProps["Link"];
  /** The signed-in operator's id. */
  me: string;
  /** The instance's public address, which an invitation's link starts with. Blank to use the address the console is open at. */
  origin: string;
  invite: InviteCardProps["invite"];
  revokeInvitation: (id: string) => Promise<Changed>;
  setRole: (userId: string, role: OperatorRole) => Promise<Changed>;
  /** Taking yourself off answers with `left`: there is no team to show someone who is no longer on it. */
  remove: (userId: string) => Promise<Changed | { ok: true; left: true }>;
  /** Where someone who has just left goes. */
  onLeft: () => void;
}

/** Those the identity provider spoke for. */
type MethodsHeld = Promise<Readonly<Record<string, HeldSignInMethod[]>>>;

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

/** Who someone is, then the first way they sign in: a passkey if they have one. A long address gives way to it. */
function WithSignIn({ methods, id, children }: { methods: MethodsHeld | null; id: string; children: ReactNode }) {
  if (!methods) return children;
  return (
    <span className="flex">
      <span className="truncate">{children}</span>
      <Suspense fallback={null}><FirstWay methods={methods} id={id} /></Suspense>
    </span>
  );
}
function FirstWay({ methods, id }: { methods: MethodsHeld; id: string }) {
  const [first] = signInMethodLabels(use(methods)[id] ?? []);
  return first ? <span className="shrink-0 animate-[fade-in_240ms_ease-out]">&nbsp;· {first}</span> : null;
}

/** Every way, for the sheet: "Passkey, password". */
function SignsInWith({ methods, id }: { methods: MethodsHeld; id: string }) {
  const [first, ...rest] = signInMethodLabels(use(methods)[id] ?? []);
  return first ? [first, ...rest.map((label) => (label === "Password" || label === "Passkey" ? label.toLowerCase() : label))].join(", ") : "Not known";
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

/** The people who run this instance. Owners invite, change roles and remove; everyone else sees who is here and can leave. */
export function TeamView({ team: initial, people, methods, agents, Link, me, origin, invite, revokeInvitation, setRole, remove, onLeft }: TeamViewProps) {
  const [team, setTeam] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const wasInviting = useRef(false);
  const landing = useRef<{ id: string; land: (to: HTMLElement | null) => void } | null>(null);
  const [managing, setManaging] = useState<{ operator: TeamOperator; role: OperatorRole; step: "person" | "role" | "remove" } | null>(null);
  const [revoking, setRevoking] = useState<OperatorInvitation | null>(null);
  const owner = team.role === "owner";
  // Only an owner gives a role. Where the team also has people with none, whoever may invite people invites those.
  const invitesPeople = useOperatorCan()("invite_people") && people !== undefined;
  const places: Place[] = [...(invitesPeople ? (["none"] as const) : []), ...(owner ? OPERATOR_ROLES : [])];
  const letIn = usePeopleInvitations(people ? { ...people.invitations, Link } : NO_INVITATIONS, "Invitations without a role");
  const operators: Row[] = team.operators.map((operator) => ({ id: operator.user_id, name: operator.name, email: operator.email, operator, budget: people?.budgets[operator.user_id] ?? null }));
  const others: Row[] = (people?.rows ?? []).filter((person) => !team.operators.some((operator) => operator.user_id === person.id)).map((person) => ({ id: person.id, name: person.name, email: person.email, operator: null, budget: person }));
  const arrived = useArrivals(me, [...operators, ...others].map(({ id, operator }) => ({ id, onTeam: operator !== null })));

  /** Runs a change and shows the team it answers with, or why nothing changed. */
  const run = async (change: () => Promise<Changed | { ok: true; left: true }>, done: () => void) => {
    setBusy(true);
    setError(null);
    try {
      const result = await answered(change());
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

  const closeInvite: InviteCardProps["close"] = (made, badge) => {
    if (made && badge) landing.current = { id: made.id, land: lift(badge, badge.querySelector("[data-portrait]")) };
    if (made) setTeam(made.team);
    setInviting(false);
    letIn.form.close();
  };
  useLayoutEffect(() => {
    // The button is off while the card is open, so it can only be given the focus back afterwards.
    if (wasInviting.current && !inviting) opener.current?.focus({ preventScroll: true });
    wasInviting.current = inviting;
    if (inviting || !landing.current) return;
    const { id, land } = landing.current;
    landing.current = null;
    land(document.querySelector<HTMLElement>(`[data-entry="${CSS.escape(id)}"]`));
  }, [inviting]);
  const closeManage = () => {
    setManaging(null);
    setError(null);
  };
  const managed = managing?.operator ?? null;
  const leaving = managed?.user_id === me;

  const entry = (row: Row) => {
    const { operator } = row;
    const arriving = arrived.has(row.id);
    const detail = arriving ? <span className="text-brand">{operator ? <>Joined <Ago at={operator.since} /></> : "New since you were last here"}</span> : <WithSignIn methods={operator ? methods : null} id={row.id}>{row.email ?? (operator ? joined(operator) : "No email")}</WithSignIn>;
    const line = { mark: initials(row.name), name: row.name, arriving, badge: row.id === me ? <Badge>You</Badge> : undefined, detail, aside: <Standing role={operator?.role ?? null} left={people ? row.budget?.remaining : undefined} /> };
    // Someone with no role has nothing to manage here, so their line leads straight to their page.
    return operator ? <Entry key={row.id} {...line} onOpen={() => setManaging({ operator, role: operator.role, step: "person" })} /> : <Entry key={row.id} {...line} link={{ href: pageOf(row.id), Link }} />;
  };

  return (
    <ConsolePage
      title="Team"
      narrow
      actions={
        places.length > 0 ? <Button size="sm" variant="primary" ref={opener} disabled={inviting} onClick={() => setInviting(true)}><Plus />Invite</Button> : null
      }
    >
      {people ? <NamesNote names={people.names} signIn={people.signIn} /> : null}
      <MakesRoom surface={inviting ? <InviteCard places={places} people={letIn.form} origin={origin} invite={invite} close={closeInvite} /> : null}>
        <Panel title="People">
          <EntryList label="People">
            {operators.map(entry)}
            {owner ? team.invitations.map((invitation) => <Entry key={invitation.id} id={invitation.id} mark={null} name="Waiting for them" detail={<Expiring at={invitation.expires_at} />} aside={OPERATOR_ROLE_COPY[invitation.role].name} onOpen={() => setRevoking(invitation)} />) : null}
            {others.map(entry)}
          </EntryList>
        </Panel>

        {people ? letIn.list : null}

        {agents}
      </MakesRoom>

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
                ["Signs in with", methods ? <Suspense key="methods" fallback="…"><SignsInWith methods={methods} id={managed.user_id} /></Suspense> : null],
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
