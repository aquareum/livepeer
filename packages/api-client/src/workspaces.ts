import type { Workspace, WorkspaceRole } from "./provider/types";

/**
 * What a person may do in an account, by their role in it (docs/workspaces.md §3). The owner handles money,
 * admins handle people and keys, members make things. A personal account's one person is its owner.
 * The API client refuses with these rules and the screens hide with them, so the two can't disagree.
 */
export type AccountAction =
  /** Make things and spend the account's credit. */
  | "spend"
  /** See what every member and key used, not only their own. */
  | "view_all_usage"
  /** Invite people, cancel invitations, remove members, change roles. */
  | "manage_members"
  /** Make and revoke API keys. */
  | "manage_keys"
  | "rename"
  /** Change the plan and buy credit. */
  | "manage_billing"
  | "transfer_ownership";

const ALLOWED: Record<WorkspaceRole, ReadonlySet<AccountAction>> = {
  owner: new Set(["spend", "view_all_usage", "manage_members", "manage_keys", "rename", "manage_billing", "transfer_ownership"]),
  admin: new Set(["spend", "view_all_usage", "manage_members", "manage_keys", "rename"]),
  member: new Set(["spend"]),
};

export function can(role: WorkspaceRole, action: AccountAction): boolean {
  return ALLOWED[role].has(action);
}

/** Whether someone is shown what is left in the account: a member sees what they used, and not what there is. */
export function seesBalance({ kind, role }: { kind: "personal" | "workspace"; role: WorkspaceRole }): boolean {
  return kind === "personal" || role !== "member";
}

/**
 * Whether a workspace is the one someone was given when they arrived, which has their id, with nobody else in it yet. The
 * console shows it as the person and not as a workspace. One that someone made is a workspace whoever is in it.
 */
export const isJustThem = ({ id, owner_id, member_count }: Pick<Workspace, "id" | "owner_id" | "member_count">): boolean => id === owner_id && member_count <= 1;

/** What someone may set out to spend, as far as they are told. A member isn't, so nothing is held back here and the instance has the last word. */
export const spendable = ({ credits, withheld }: { credits: number; withheld?: true }): number => (withheld ? Number.POSITIVE_INFINITY : credits);

/** At this much of what was added, or less, its owner and admins are told a workspace is running low. */
export const LOW_SHARE = 0.1;

/** Whether someone may remove another member. Nobody removes the owner, and leaving is not removing. */
export function canRemoveMember(actor: WorkspaceRole, target: WorkspaceRole): boolean {
  return can(actor, "manage_members") && target !== "owner";
}

/** Whether someone may move another member between admin and member. Ownership moves only by transfer. */
export function canChangeRole(actor: WorkspaceRole, target: WorkspaceRole): boolean {
  return can(actor, "manage_members") && target !== "owner";
}

/** Anyone but the owner may leave; the owner transfers the workspace first. */
export function canLeave(role: WorkspaceRole): boolean {
  return role !== "owner";
}

/** The roles a person can be invited with or changed to. */
export const ASSIGNABLE_ROLES = ["admin", "member"] as const satisfies ReadonlyArray<Exclude<WorkspaceRole, "owner">>;

/** A request the caller's role in the account doesn't allow. */
export class NotAllowed extends Error {
  constructor(message = "Your role in this workspace doesn't allow that.") {
    super(message);
    this.name = "NotAllowed";
  }
}

/** A workspace's name as it is kept. Refuses one too short to read or too long for the menu. */
export function workspaceName(name: string): string {
  const value = name.trim().replace(/\s+/g, " ");
  if (value.length < 2 || value.length > 48) throw new Error("A workspace's name has 2 to 48 characters.");
  return value;
}

/** The address an invitation is for, as it is compared. Null is a link for whoever has it. */
export function invitedAddress(email: string | null): string | null {
  const address = email === null ? null : email.trim().toLowerCase();
  if (address !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw new Error("That doesn't look like an email address.");
  return address;
}
