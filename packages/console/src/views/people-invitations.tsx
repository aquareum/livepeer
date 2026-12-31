"use client";

import { MAX_INVITATION_DAYS, MAX_INVITATION_LABEL, MAX_INVITATION_USES, INVITATION_DAYS, type NewPersonInvitation, type PersonInvitation } from "@livepeer/api-client";
import { answered, Badge, Button, Field, Input, Sheet, useCopied } from "@livepeer/ui";
import { Check, Copy, UserPlus } from "lucide-react";
import { useState, type ComponentType, type ReactNode } from "react";

import { count, day, moment } from "../components/format";
import { GapNote, Panel } from "../components/parts";
import { Table } from "../components/table";
import { When } from "../components/when";
import { useOperatorCan } from "../shell/role";

type LinkType = ComponentType<{ href: string; className?: string; children: ReactNode }>;

/** A link for new people, with the names sign-in gives for whoever came through it. */
export interface PersonInvitationRow extends PersonInvitation {
  people: Array<{ user_id: string; name: string | null; joined_at: string }>;
}

export type InvitationsChanged = { ok: true; invitations: PersonInvitationRow[]; made?: NewPersonInvitation } | { ok: false; error: string };

export interface PeopleInvitationsProps {
  invitations: PersonInvitationRow[];
  /** How new accounts are let in, which decides whether a link is needed at all. */
  signUp: "open" | "invite" | "closed";
  /** The instance's public address, which a link starts with. Blank to use the address the console is open at. */
  origin: string;
  create: (input: { label: string; maxUses: number; expiresAt: string | null }) => Promise<InvitationsChanged>;
  revoke: (id: string) => Promise<InvitationsChanged>;
  Link: LinkType;
}

const DAY_MS = 86_400_000;
/** A date field's value, in the browser's own day. */
const dateValue = (at: number) => {
  const date = new Date(at);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
/** The end of a chosen day where the operator is, so "runs out 19 December" lasts through the 19th. */
const endOf = (value: string) => new Date(`${value}T23:59:59`).toISOString();

const STATUS: Record<PersonInvitation["status"], { label: string; tone: "neutral" | "live" | "warn" }> = {
  waiting: { label: "open", tone: "live" },
  full: { label: "full", tone: "neutral" },
  expired: { label: "ran out", tone: "neutral" },
  revoked: { label: "withdrawn", tone: "warn" },
};

/** Where a link stands, in a line: what the Status and Runs out columns say between them. */
const standing = (invitation: Pick<PersonInvitation, "status" | "expires_at">): string =>
  invitation.status === "revoked" ? "Withdrawn" : invitation.status === "expired" ? `Ran out ${day(invitation.expires_at)}` : `${invitation.status === "full" ? "Full. " : ""}Runs out ${day(invitation.expires_at)}`;

/** "12 of 50 joined", or for a link made for one person, whether they have. */
export const joinedOf = (invitation: Pick<PersonInvitation, "used" | "max_uses">): string =>
  invitation.max_uses === 1 ? (invitation.used === 1 ? "Joined" : "Not joined yet") : `${count(invitation.used)} of ${count(invitation.max_uses)} joined`;

/**
 * The links that let new people make an account while sign-up is by invitation or closed: the button that
 * makes one, and the list of them. One link admits as many people as it was made for, so one link runs a
 * closed beta. A link is shown once, when it is made.
 *
 * Returned in parts, because the button sits in the page's header and the list further down, and because Team
 * asks for a role first, on the same card as the form: it takes `list` and `form` and leaves `action` and `panel`.
 */
export function usePeopleInvitations({ invitations: initial, signUp, origin, create, revoke, Link }: PeopleInvitationsProps, title = "Invitations"): {
  action: ReactNode;
  panel: ReactNode;
  list: ReactNode;
  form: { start: () => void; close: () => void; fields: ReactNode; /** A link is being made or withdrawn. */ busy: boolean; made: { link: string; says: string } | null };
} {
  const can = useOperatorCan();
  const [invitations, setInvitations] = useState(initial);
  const [draft, setDraft] = useState<{ label: string; uses: string; until: string; made: NewPersonInvitation | null } | null>(null);
  const [showing, setShowing] = useState<PersonInvitationRow | null>(null);
  const [revoking, setRevoking] = useState<PersonInvitationRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Only read once a link exists, which is after a click, so the address is the browser's own.
  const link = draft?.made ? `${origin || window.location.origin}${draft.made.path}` : "";
  const { copied, copy } = useCopied(link);

  const open = () => {
    setError(null);
    setDraft({ label: "", uses: "1", until: dateValue(Date.now() + INVITATION_DAYS * DAY_MS), made: null });
  };
  const close = () => {
    setDraft(null);
    setError(null);
  };

  const run = async (change: () => Promise<InvitationsChanged>, done: (result: Extract<InvitationsChanged, { ok: true }>) => void, failed: string) => {
    setBusy(true);
    setError(null);
    try {
      const result = await answered(change());
      if (!result.ok) return setError(result.error);
      setInvitations(result.invitations);
      done(result);
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : failed);
    } finally {
      setBusy(false);
    }
  };

  const uses = Number(draft?.uses);
  const ready = draft !== null && draft.label.trim() !== "" && Number.isInteger(uses) && uses >= 1 && uses <= MAX_INVITATION_USES && draft.until !== "";

  const action = can("invite_people") ? <Button size="sm" variant="primary" onClick={open}><UserPlus />Invite people</Button> : null;

  const says = draft?.made ? `${draft.made.max_uses === 1 ? "One person" : `Up to ${count(draft.made.max_uses)} people`} can make an account with it until it runs out on ${day(draft.made.expires_at)}.` : "";

  const handOver = (
    <div className="flex flex-col gap-3">
      <p className="break-all rounded-field bg-muted px-3 py-2.5 font-mono text-[12px]">{link}</p>
      <p className="text-caption text-muted-foreground">{says}</p>
      <div className="flex gap-2">
        <Button
          className="flex-1"
          onClick={copy}
        >
          {copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy link"}
        </Button>
        <Button variant="primary" className="flex-1" onClick={close}>Done</Button>
      </div>
    </div>
  );

  const fields = draft ? (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        void run(() => create({ label: draft.label, maxUses: uses, expiresAt: endOf(draft.until) }), (result) => setDraft({ ...draft, made: result.made ?? null }), "The link wasn't made.");
      }}
    >
      <Field label="Name" hint="Only you see this.">
        <Input value={draft.label} onChange={(event) => setDraft({ ...draft, label: event.target.value })} placeholder="December beta" maxLength={MAX_INVITATION_LABEL} required autoFocus />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="How many people">
          <Input type="number" inputMode="numeric" min={1} max={MAX_INVITATION_USES} step={1} value={draft.uses} onChange={(event) => setDraft({ ...draft, uses: event.target.value })} required className="font-mono" />
        </Field>
        <Field label="Runs out">
          <Input type="date" min={dateValue(Date.now() + DAY_MS)} max={dateValue(Date.now() + (MAX_INVITATION_DAYS - 1) * DAY_MS)} value={draft.until} onChange={(event) => setDraft({ ...draft, until: event.target.value })} required className="font-mono" />
        </Field>
      </div>
      {signUp === "open" ? <p className="text-caption text-muted-foreground">Sign-up is open, so anyone can already make an account. A link counts once sign-up is by invitation or closed, which is set in Settings.</p> : null}
      {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
      <Button type="submit" variant="primary" disabled={busy || !ready}>{busy ? "Making the link…" : "Make link"}</Button>
    </form>
  ) : null;

  const list = (
    <>
      {invitations.length > 0 ? (
        <Panel title={title} description="Links that let new people make an account. A link is shown when it's made and not again, so withdraw one and make another if it goes astray." className="mt-8">
          <Table
            caption="Invitations"
            rows={invitations}
            rowKey={(invitation) => invitation.id}
            empty="No invitations."
            columns={[
              {
                key: "label", header: "Invitation", sort: (invitation) => invitation.label,
                cell: (invitation) => (
                  <>
                    <span className="font-medium">{invitation.label}</span>
                    {/* A narrow screen has no room for the Status and Runs out columns, so both go under the name. */}
                    <span className="block whitespace-nowrap text-caption text-muted-foreground md:hidden">{standing(invitation)}</span>
                  </>
                ),
              },
              {
                key: "joined", header: "Joined", sort: (invitation) => invitation.used,
                cell: (invitation) =>
                  invitation.used > 0 ? (
                    <button type="button" className="whitespace-nowrap text-foreground underline underline-offset-2" onClick={() => setShowing(invitation)}>{joinedOf(invitation)}</button>
                  ) : (
                    <span className="whitespace-nowrap text-muted-foreground">{joinedOf(invitation)}</span>
                  ),
              },
              { key: "status", header: "Status", sort: (invitation) => STATUS[invitation.status].label, cell: (invitation) => <Badge tone={STATUS[invitation.status].tone} className="whitespace-nowrap">{STATUS[invitation.status].label}</Badge>, wide: true },
              { key: "made", header: "Made", sort: (invitation) => moment(invitation.created_at), cell: (invitation) => <When at={invitation.created_at} />, mono: true, align: "right", wide: true },
              { key: "expires", header: "Runs out", sort: (invitation) => moment(invitation.expires_at), cell: (invitation) => <When at={invitation.expires_at} />, mono: true, align: "right", wide: true },
              ...(can("invite_people")
                ? [{ key: "act", header: "", align: "right" as const, cell: (invitation: PersonInvitationRow) => (invitation.status === "waiting" || invitation.status === "full" ? <Button size="sm" variant="ghost" onClick={() => { setError(null); setRevoking(invitation); }}>Withdraw</Button> : null) }]
                : []),
            ]}
          />
          {signUp === "open" ? <GapNote className="mt-3">Sign-up is open, so anyone can make an account without a link. These count once sign-up is by invitation or closed.</GapNote> : null}
        </Panel>
      ) : null}

      <Sheet open={showing !== null} onOpenChange={(next) => !next && setShowing(null)} title={showing?.label ?? ""} description={showing ? `${joinedOf(showing)}. Runs out ${day(showing.expires_at)}.` : undefined}>
        <ul className="divide-y divide-hairline rounded-card border border-hairline text-[13px]">
          {(showing?.people ?? []).map((person) => (
            <li key={person.user_id} className="flex items-center justify-between gap-3 px-3 py-2">
              <Link href={`/console/customers/${encodeURIComponent(person.user_id)}`} className="min-w-0 truncate text-foreground underline underline-offset-2">{person.name ?? person.user_id}</Link>
              <span className="shrink-0 font-mono text-caption text-muted-foreground"><When at={person.joined_at} /></span>
            </li>
          ))}
        </ul>
        {showing && showing.people.length < showing.used ? (
          <p className="mt-3 text-caption text-muted-foreground">{showing.used - showing.people.length === 1 ? "1 person who joined has" : `${showing.used - showing.people.length} people who joined have`} since deleted their account.</p>
        ) : null}
      </Sheet>

      <Sheet
        open={revoking !== null}
        onOpenChange={(next) => !next && setRevoking(null)}
        title={`Withdraw “${revoking?.label ?? ""}”?`}
        description={revoking && revoking.used > 0 ? "Its link stops working. The people who already joined keep their accounts." : "Its link stops working. Anyone you sent it to will need a new one."}
      >
        <div className="flex flex-col gap-3">
          {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => setRevoking(null)}>Keep it</Button>
            <Button variant="destructive" className="flex-1" disabled={busy} onClick={() => revoking && void run(() => revoke(revoking.id), () => setRevoking(null), "The link wasn't withdrawn. Try again.")}>
              {busy ? "Withdrawing…" : "Withdraw"}
            </Button>
          </div>
        </div>
      </Sheet>
    </>
  );

  const panel = (
    <>
      {list}
      <Sheet
        open={draft !== null}
        onOpenChange={(next) => !next && close()}
        title={draft?.made ? "Copy the link now" : "Invite people"}
        description={draft?.made ? "It's shown once. Send it to the people you're inviting." : "You'll get a link to send. Whoever opens it signs in and gets an ordinary account, with no place on the team."}
      >
        {draft?.made ? handOver : fields}
      </Sheet>
    </>
  );

  return { action, panel, list, form: { start: open, close, fields, busy, made: draft?.made ? { link, says } : null } };
}
