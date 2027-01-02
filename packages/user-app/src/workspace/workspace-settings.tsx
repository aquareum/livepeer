"use client";

import type { WorkspaceDetail, WorkspaceMemberRow } from "@livepeer/api-client";
import type { WorkspaceInvitation, WorkspaceRole } from "@livepeer/api-client/provider";
import { ASSIGNABLE_ROLES, can, canChangeRole, canLeave, canRemoveMember } from "@livepeer/api-client/workspaces";
import { Badge, Button, Card, Field, Input, Row, Section, Segmented, Sheet, useCopied } from "@livepeer/ui";
import { Check, Copy, UserPlus, Wallet } from "lucide-react";
import { useState, useTransition, type FormEvent } from "react";

import { typedOf } from "../connect/limit-fields";
import { useCredits } from "../shell/credits";
import { useMoney } from "../shell/money";
import { PersonMark, ROLE_LABEL, ROLE_SUMMARY, WorkspaceMark, count, type Outcome } from "./shared";

type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export interface WorkspaceSettingsProps {
  detail: WorkspaceDetail;
  rename: (name: string) => Promise<Outcome<string>>;
  invite: (input: { email: string | null; role: AssignableRole }) => Promise<Outcome<WorkspaceInvitation>>;
  revokeInvitation: (invitationId: string) => Promise<Outcome<boolean>>;
  setRole: (userId: string, role: AssignableRole) => Promise<Outcome<WorkspaceRole>>;
  /** The most someone may spend here in a month, as typed. Empty is no limit. */
  setLimit: (userId: string, typed: string) => Promise<Outcome>;
  remove: (userId: string) => Promise<Outcome<boolean>>;
  transfer: (userId: string) => Promise<Outcome<string>>;
  leave: () => Promise<Outcome>;
  /** Starts another workspace, and moves there. */
  create: (name: string) => Promise<Outcome>;
}

const ROLE_OPTIONS = ASSIGNABLE_ROLES.map((role) => ({ value: role, label: ROLE_LABEL[role] }));
const day = (value: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(value));

function expiry(invitation: WorkspaceInvitation): string {
  const days = Math.ceil((Date.parse(invitation.expires_at) - Date.now()) / 86_400_000);
  return days <= 1 ? "expires today" : `expires in ${days} days`;
}

/** Copies an invitation's link, and says so for a moment. The link is shown only where the browser won't copy it. */
function CopyLink({ token, variant = "ghost" }: { token: string; variant?: "ghost" | "primary" }) {
  const link = typeof window === "undefined" ? "" : `${window.location.origin}/join/${token}`;
  const { copied, refused, copy } = useCopied(link);
  if (refused) return <p className="min-w-0 select-all break-all rounded-field bg-muted px-3 py-2 font-mono text-[12px]">{link}</p>;
  return (
    <Button variant={variant} size={variant === "primary" ? "md" : "sm"} onClick={copy}>
      {copied ? <Check /> : <Copy />}
      {copied ? "Copied" : "Copy link"}
    </Button>
  );
}

/**
 * The workspace the person is working in: its name, who belongs and what each has used, the invitations
 * waiting, and the way out. What each control does is decided by the reader's role (`can`).
 */
export function WorkspaceSettings({ detail, rename, invite, revokeInvitation, setRole, setLimit, remove, transfer, leave, create }: WorkspaceSettingsProps) {
  const { workspace, role, members, invitations, viewer_id } = detail;
  const { amount, figure, balance, ownerPays, creditsPerUsd } = useMoney();
  const { credits } = useCredits();
  // In the company's own workspace nobody buys or plans anything, and it isn't anyone's to hand on.
  const company = workspace.paid_by === "instance";
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"rename" | "invite" | "leave" | "create" | null>(null);
  const [name, setName] = useState(workspace.name);
  const [newName, setNewName] = useState("");
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<AssignableRole>("member");
  const [invited, setInvited] = useState<WorkspaceInvitation | null>(null);
  const [managing, setManaging] = useState<{ userId: string; step: "manage" | "remove" | "transfer" } | null>(null);
  const [confirmName, setConfirmName] = useState("");
  const managed = managing ? members.find((member) => member.user_id === managing.userId) ?? null : null;
  const owner = members.find((member) => member.role === "owner");

  /** Runs an action; closes what's open when it works, shows why when it doesn't. */
  const run = <T,>(action: () => Promise<Outcome<T>>, done?: (data: T) => void) => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result) return;
      if (result.ok) done?.(result.data);
      else setError(result.error);
    });
  };
  const close = () => {
    setSheet(null);
    setManaging(null);
    setInvited(null);
    setError(null);
    setConfirmName("");
  };

  const submitInvite = (event: FormEvent) => {
    event.preventDefault();
    run(() => invite({ email: email.trim() || null, role: inviteRole }), (invitation) => {
      setInvited(invitation);
      setEmail("");
    });
  };
  const submitNew = (event: FormEvent) => {
    event.preventDefault();
    // On success the action moves to the new workspace, so only a refusal comes back.
    run(() => create(newName), close);
  };
  const submitRename = (event: FormEvent) => {
    event.preventDefault();
    run(() => rename(name), close);
  };

  const usage = (member: WorkspaceMemberRow) =>
    member.limit ? `${figure(member.limit.spent)} of ${amount(member.limit.credits)} this month` : (member.credits === null ? null : member.jobs ? `${amount(member.credits)} · ${count(member.jobs)} ${member.jobs === 1 ? "job" : "jobs"}` : "Nothing used yet");
  const manageable = (member: WorkspaceMemberRow) => !company && member.user_id !== viewer_id && (canChangeRole(role, member.role) || canRemoveMember(role, member.role));

  return (
    <>
      <Card className="mb-8 flex flex-wrap items-center gap-4 p-5">
        <WorkspaceMark name={workspace.name} className="size-12 rounded-[13px] text-lead" />
        <div className="min-w-0 flex-1">
          <h2 className="flex flex-wrap items-center gap-2 text-lead font-semibold">
            <span className="truncate">{workspace.name}</span>
            {workspace.status === "paused" ? <Badge tone="warn">Suspended</Badge> : null}
          </h2>
          <p className="mt-0.5 text-caption text-muted-foreground">
            {workspace.member_count === 1 ? "Only you so far" : `${workspace.member_count} people · You're ${role === "member" ? "a member" : role === "admin" ? "an admin" : "the owner"}`}
          </p>
        </div>
        {can(role, "rename") ? <Button onClick={() => { setName(workspace.name); setSheet("rename"); }}>Rename</Button> : null}
      </Card>

      {workspace.status === "paused" ? (
        <p role="status" className="mb-8 rounded-card border border-hairline bg-muted px-4 py-3 text-caption text-muted-foreground">
          This workspace is suspended, so nothing can be made in it for now. Your other workspaces still work.
        </p>
      ) : null}

      <section className="mb-8">
        <div className="mb-3 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-body font-semibold">People</h2>
            <p className="mt-1 max-w-[52ch] text-caption text-muted-foreground">
              Everyone here spends from one balance. What you make is yours alone until you share it.{company && can(role, "manage_members") ? " People are added and removed in the console." : ""}
            </p>
          </div>
          {can(role, "manage_members") && !company ? <Button variant="primary" className="shrink-0" onClick={() => setSheet("invite")}><UserPlus />Invite</Button> : null}
        </div>
        <Card className="divide-y divide-hairline">
          {members.map((member) => (
            <div key={member.user_id} className="flex items-center gap-3 px-4 py-3">
              <PersonMark name={member.name} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-body font-medium">
                  <span className="truncate">{member.name}</span>
                  {member.user_id === viewer_id ? <span className="shrink-0 text-caption font-normal text-subtle-foreground">You</span> : null}
                </p>
                {/* On a phone the usage takes its own line, so neither it nor the address is cut short. */}
                <p className="mt-0.5 text-caption text-muted-foreground sm:truncate">
                  <span className="block truncate sm:inline">
                    <span className="font-medium text-foreground sm:hidden">{ROLE_LABEL[member.role]} · </span>
                    {member.email ?? "No email"}
                  </span>
                  {usage(member) ? (
                    <span className="block whitespace-nowrap font-mono text-[11px] text-subtle-foreground sm:inline">
                      <span className="hidden sm:inline"> · </span>
                      {usage(member)}
                    </span>
                  ) : null}
                </p>
              </div>
              {/* The role is a badge where there is room, and leads the second line on a phone. */}
              <Badge tone={member.role === "owner" ? "live" : "neutral"} className="hidden shrink-0 sm:inline-flex">{ROLE_LABEL[member.role]}</Badge>
              {manageable(member) ? (
                <Button variant="ghost" size="sm" className="shrink-0" onClick={() => setManaging({ userId: member.user_id, step: "manage" })}>Manage</Button>
              ) : null}
            </div>
          ))}
        </Card>
      </section>

      {can(role, "manage_members") && !company && invitations.length > 0 ? (
        <section className="mb-8">
          <h2 className="mb-1 text-body font-semibold">Invitations</h2>
          <p className="mb-3 max-w-[64ch] text-caption text-muted-foreground">Links nobody has used yet. Each works once, for 7 days.</p>
            <Card className="divide-y divide-hairline">
              {invitations.map((invitation) => (
                <div key={invitation.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                  <div className="min-w-[180px] flex-1">
                    <p className="flex items-center gap-2 text-body font-medium">
                      <span className="truncate">{invitation.email ?? "Anyone with the link"}</span>
                      {invitation.status === "expired" ? <Badge tone="warn">Expired</Badge> : null}
                    </p>
                    <p className="mt-0.5 text-caption text-muted-foreground">
                      {ROLE_LABEL[invitation.role]} · invited by {invitation.invited_by_name} on {day(invitation.created_at)}
                      {invitation.status === "pending" ? ` · ${expiry(invitation)}` : ""}
                    </p>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-1">
                    {invitation.status === "pending" ? <CopyLink token={invitation.token} /> : null}
                    <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => revokeInvitation(invitation.id))}>Cancel</Button>
                  </div>
                </div>
              ))}
            </Card>
          {error && !sheet && !managing ? <p role="alert" className="mt-3 text-caption text-destructive">{error}</p> : null}
        </section>
      ) : null}

      <Section title="Other workspaces">
        {canLeave(role) ? (
          <Row label="Leave this workspace" hint="What you shared stays in its library.">
            <Button onClick={() => setSheet("leave")}>Leave</Button>
          </Row>
        ) : null}
        <Row label="Start another workspace" hint="For a separate team, with a balance of its own.">
          <Button onClick={() => { setNewName(""); setSheet("create"); }}>New workspace</Button>
        </Row>
      </Section>

      <Sheet open={sheet === "create"} onOpenChange={(open) => !open && close()} title="New workspace" description="For a separate team, with a balance and a library of its own.">
        <form onSubmit={submitNew} className="flex flex-col gap-4">
          <Field label="Name" hint="You can change it later.">
            <Input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="Northlight Studio" minLength={2} maxLength={48} autoFocus required />
          </Field>
          {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
          <Button type="submit" variant="primary" disabled={pending || newName.trim().length < 2}>{pending ? "Creating…" : "Create workspace"}</Button>
        </form>
      </Sheet>

      <Sheet open={sheet === "rename"} onOpenChange={(open) => !open && close()} title="Rename workspace" description="Everyone in the workspace sees the new name.">
        <form onSubmit={submitRename} className="flex flex-col gap-4">
          <Field label="Name">
            <Input value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={48} autoFocus required />
          </Field>
          {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
          <Button type="submit" variant="primary" disabled={pending || name.trim().length < 2}>{pending ? "Saving…" : "Save name"}</Button>
        </form>
      </Sheet>

      <Sheet
        open={sheet === "invite"}
        onOpenChange={(open) => !open && close()}
        title={invited ? "Send them this link" : `Invite to ${workspace.name}`}
        description={invited ? invited.email ? `Only ${invited.email} can use it, once, in the next 7 days.` : "Whoever has it can use it, once, in the next 7 days." : "You’ll get a link to send them. It works once, for 7 days."}
      >
        {invited ? (
          <div className="flex flex-col gap-3">
            <CopyLink token={invited.token} variant="primary" />
            <Button onClick={() => setInvited(null)}>Invite another</Button>
          </div>
        ) : (
          <form onSubmit={submitInvite} className="flex flex-col gap-4">
            <Field label="Email" hint="Optional. With one, only that person can use the link.">
              <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@company.com" autoComplete="off" />
            </Field>
            <div>
              <span className="mb-1.5 block text-caption font-medium text-foreground">Role</span>
              <Segmented label="Role" options={ROLE_OPTIONS} value={inviteRole} onValueChange={setInviteRole} />
              <p className="mt-2 text-caption text-muted-foreground">{ROLE_SUMMARY[inviteRole]}</p>
            </div>
            <p className="flex gap-2.5 rounded-field bg-muted px-3 py-2.5 text-caption text-foreground">
              <Wallet className="mt-px size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
              <span>They’ll spend from {workspace.name}’s balance. {balance(credits)}{ownerPays ? "" : " credits"} left.</span>
            </p>
            {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
            <Button type="submit" variant="primary" disabled={pending}>{pending ? "Making…" : "Make the link"}</Button>
          </form>
        )}
      </Sheet>

      <Sheet
        open={managed !== null}
        onOpenChange={(open) => !open && close()}
        title={managing?.step === "remove" ? `Remove ${managed?.name ?? ""}?` : managing?.step === "transfer" ? `Make ${managed?.name ?? ""} the owner?` : (managed?.name ?? "")}
        description={
          managing?.step === "remove"
            ? `They lose ${workspace.name} straight away. What they shared stays, and so do any API keys they made here. Their other workspaces aren’t touched.`
            : managing?.step === "transfer"
              ? `They take over the plan and balance of ${workspace.name}, and you become an admin. Only they can hand it back.`
              : (managed?.email ?? undefined)
        }
      >
        {managed && managing?.step === "manage" ? (
          <div className="flex flex-col gap-5">
            {canChangeRole(role, managed.role) ? (
              <div>
                <span className="mb-1.5 block text-caption font-medium text-foreground">Role</span>
                <Segmented
                  label="Role"
                  options={ROLE_OPTIONS}
                  value={managed.role === "admin" ? "admin" : "member"}
                  onValueChange={(next) => next !== managed.role && run(() => setRole(managed.user_id, next))}
                />
                <p className="mt-2 text-caption text-muted-foreground">{ROLE_SUMMARY[managed.role]}</p>
              </div>
            ) : null}
            {canChangeRole(role, managed.role) ? (
              <form
                key={managed.user_id}
                onSubmit={(event) => {
                  event.preventDefault();
                  const typed = String(new FormData(event.currentTarget).get("limit") ?? "");
                  run(() => setLimit(managed.user_id, typed), close);
                }}
              >
                <Field label={`Most they can spend a month (${ownerPays ? "USD" : "credits"})`} hint="Leave it empty for no limit.">
                  <div className="flex gap-2">
                    <Input name="limit" type="number" inputMode="decimal" min={ownerPays ? "0.01" : "1"} step={ownerPays ? "0.01" : "1"} defaultValue={typedOf(managed.limit?.credits ?? null, { ownerPays, creditsPerUsd })} placeholder="No limit" className="font-mono" />
                    <Button type="submit" className="shrink-0" disabled={pending}>Save</Button>
                  </div>
                </Field>
              </form>
            ) : null}
            {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
            <div className="flex flex-col gap-2">
              {can(role, "transfer_ownership") && !company ? <Button disabled={pending} onClick={() => setManaging({ userId: managed.user_id, step: "transfer" })}>Make owner…</Button> : null}
              {canRemoveMember(role, managed.role) ? (
                <Button variant="ghost" className="text-destructive hover:text-destructive" disabled={pending} onClick={() => setManaging({ userId: managed.user_id, step: "remove" })}>Remove from workspace</Button>
              ) : null}
            </div>
          </div>
        ) : null}
        {managed && managing?.step === "remove" ? (
          <div className="flex flex-col gap-3">
            {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
            <div className="flex gap-2">
              <Button className="flex-1" onClick={close}>Keep them</Button>
              <Button variant="destructive" className="flex-1" disabled={pending} onClick={() => run(() => remove(managed.user_id), close)}>{pending ? "Removing…" : "Remove"}</Button>
            </div>
          </div>
        ) : null}
        {managed && managing?.step === "transfer" ? (
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              run(() => transfer(managed.user_id), close);
            }}
          >
            <Field label={`Type “${workspace.name}” to confirm`}>
              <Input value={confirmName} onChange={(event) => setConfirmName(event.target.value)} autoComplete="off" autoFocus />
            </Field>
            {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
            <div className="flex gap-2">
              <Button className="flex-1" onClick={close}>Cancel</Button>
              <Button type="submit" variant="primary" className="flex-1" disabled={pending || confirmName.trim() !== workspace.name}>{pending ? "Transferring…" : "Transfer workspace"}</Button>
            </div>
          </form>
        ) : null}
      </Sheet>

      <Sheet
        open={sheet === "leave"}
        onOpenChange={(open) => !open && close()}
        title={`Leave ${workspace.name}?`}
        description={`You'll go back to your own workspace. What you shared here stays, and to return you'd need a new invitation${owner ? ` from ${owner.name} or an admin` : ""}.`}
      >
        <div className="flex flex-col gap-3">
          {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
          <div className="flex gap-2">
            <Button className="flex-1" onClick={close}>Stay</Button>
            <Button variant="destructive" className="flex-1" disabled={pending} onClick={() => run(leave)}>{pending ? "Leaving…" : "Leave workspace"}</Button>
          </div>
        </div>
      </Sheet>
    </>
  );
}
