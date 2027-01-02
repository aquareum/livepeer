import "server-only";

import { INVITATION_DAYS, NotAllowed, invitedAddress, workspaceName, type PaymentProvider, type Workspace, type WorkspaceInvitation, type WorkspaceMember, type WorkspaceMembership, type WorkspaceRole } from "@livepeer/api-client";
import { and, asc, desc, eq, gt, inArray, ne, schema, sql, type Database } from "@livepeer/db";
import { createHmac, randomBytes, randomUUID } from "node:crypto";

import { seal, unseal } from "../auth/seal";
import { identitySeal } from "../data/identity";

const { workspaces, workspaceMembers: members, workspaceInvitations: invitations, workspacePeople: people } = schema;

const DAY_MS = 86_400_000;
const ROLE_ORDER: Record<WorkspaceRole, number> = { owner: 0, admin: 1, member: 2 };
const shortId = (kind: string) => `${kind}_${randomUUID().replaceAll("-", "")}`;

/** The id of the first workspace an instance pays for, which everyone on the Team is in. */
const FIRST_TEAM = "wsp_team";

type KeptByProvider = PaymentProvider["workspaces"];

export interface KeptWorkspaces extends KeptByProvider {
  /** Makes the workspace everyone on the Team is in, once, with whoever owns the instance. */
  openTeam(owner: { id: string; name: string; email?: string | null }): Promise<void>;
  /**
   * Keeps the address the identity provider says is someone's own, as they sign in. Null where it doesn't say, or says it
   * isn't. Only this brings up invitations for an address: anyone can claim one.
   */
  prove(userId: string, address: string | null): Promise<void>;
  /** Forgets someone who is deleting their account, with their own workspace. Refused while others are in one they own. Answers with the ids of those that went. */
  forget(userId: string): Promise<string[]>;
}

/**
 * Workspaces kept in the instance's own database, since the clearinghouse has accounts and no people (`docs/workspaces.md`,
 * section 11.6). Who is in one is decided here and nowhere else. What one has to spend is the clearinghouse's.
 *
 * Every change to a workspace's people holds the workspace's row, so two made at once are taken one after the other, and
 * the second is decided on what the first left. Names and addresses are sealed, and an address is found by its HMAC.
 */
export function postgresWorkspaces(db: Database, secret: string): KeptWorkspaces {
  type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
  type Row = typeof workspaces.$inferSelect;
  const identity = identitySeal(secret);
  // The kind is in what is hashed, so a token and an address can never be mistaken for one another.
  const hash = (kind: "email" | "token", value: string) => createHmac("sha256", secret).update(`workspace-${kind}:${value}`).digest("base64url");
  const named = (row: Row) => unseal<string>(row.nameSealed, secret) ?? row.id;

  const counted = async (tx: Tx | Database, rows: Row[]): Promise<Workspace[]> => {
    if (rows.length === 0) return [];
    const counts = await tx.select({ id: members.workspaceId, people: sql<number>`count(*)`.mapWith(Number) }).from(members).where(inArray(members.workspaceId, rows.map((row) => row.id))).groupBy(members.workspaceId);
    return rows.map((row) => ({ id: row.id, name: named(row), status: row.status, owner_id: row.ownerId, paid_by: row.paidBy, member_count: counts.find(({ id }) => id === row.id)?.people ?? 0, created_at: row.createdAt.toISOString() }));
  };
  const one = async (tx: Tx | Database, row: Row): Promise<Workspace> => (await counted(tx, [row]))[0]!;

  /** The workspace, held until the change is made. */
  const held = async (tx: Tx, id: string): Promise<Row> => {
    const [row] = await tx.select().from(workspaces).where(eq(workspaces.id, id)).for("update");
    if (!row) throw new Error("No such workspace.");
    return row;
  };
  const roleIn = async (tx: Tx | Database, id: string, userId: string): Promise<WorkspaceRole | null> =>
    (await tx.select({ role: members.role }).from(members).where(and(eq(members.workspaceId, id), eq(members.userId, userId))))[0]?.role ?? null;
  const personOf = async (tx: Tx | Database, userId: string) => {
    const [row] = await tx.select().from(people).where(eq(people.userId, userId));
    return row ? { ...identity.open(row.identitySealed, userId), emailHash: row.emailHash } : { name: "Former user", email: null, emailHash: null };
  };
  const member = async (tx: Tx | Database, id: string, userId: string): Promise<WorkspaceMember> => {
    const [row] = await tx.select().from(members).where(and(eq(members.workspaceId, id), eq(members.userId, userId)));
    if (!row) throw new Error("No such member.");
    const { name, email } = await personOf(tx, userId);
    return { workspace_id: id, user_id: userId, name, email, role: row.role, joined_at: row.joinedAt.toISOString() };
  };
  /** Keeps what someone is called. An address isn't lost when they are next named without one. */
  const meet = async (tx: Tx, { id, name, email = null }: { id: string; name: string; email?: string | null }): Promise<void> => {
    const address = email ?? (await personOf(tx, id)).email;
    const values = { identitySealed: identity.seal({ name, email: address }) };
    await tx.insert(people).values({ userId: id, ...values, createdAt: new Date() }).onConflictDoUpdate({ target: people.userId, set: values });
  };

  type Invited = { invitation: typeof invitations.$inferSelect; workspace: Row };
  const invited = () => db.select({ invitation: invitations, workspace: workspaces }).from(invitations).innerJoin(workspaces, eq(workspaces.id, invitations.workspaceId));
  const shown = async (tx: Tx | Database, { invitation: row, workspace }: Invited): Promise<WorkspaceInvitation> => ({
    id: row.id,
    workspace_id: row.workspaceId,
    workspace_name: named(workspace),
    email: row.emailSealed ? unseal<string>(row.emailSealed, secret) : null,
    role: row.role,
    invited_by: row.invitedBy,
    invited_by_name: (await personOf(tx, row.invitedBy)).name,
    token: unseal<string>(row.tokenSealed, secret) ?? "",
    created_at: row.createdAt.toISOString(),
    expires_at: row.expiresAt.toISOString(),
    status: row.status === "pending" && row.expiresAt.getTime() <= Date.now() ? "expired" : row.status,
  });
  /** Answers a waiting invitation, once: of two people with the same link, the second finds it used. */
  const answer = async (tx: Tx | Database, token: string, status: "accepted" | "declined") => {
    const [row] = await tx.update(invitations).set({ status }).where(and(eq(invitations.tokenHash, hash("token", token)), eq(invitations.status, "pending"), gt(invitations.expiresAt, new Date()))).returning();
    if (!row) throw new Error("That invitation is no longer open.");
    return row;
  };

  async function listForUser(userId: string): Promise<WorkspaceMembership[]> {
    const rows = await db.select({ workspace: workspaces, role: members.role }).from(members).innerJoin(workspaces, eq(workspaces.id, members.workspaceId)).where(eq(members.userId, userId));
    const all = await counted(db, rows.map(({ workspace }) => workspace));
    // Their own, then the team's for whoever runs it. What someone had before there were workspaces is in their own, so they start there.
    const place = (workspace: Workspace) => (workspace.id === userId ? 0 : workspace.paid_by === "instance" && workspace.owner_id === userId ? 1 : 2);
    return all
      .map((workspace, index) => ({ workspace, role: rows[index]!.role }))
      .sort((a, b) => place(a.workspace) - place(b.workspace) || (place(a.workspace) === 1 ? a.workspace.created_at.localeCompare(b.workspace.created_at) : 0) || a.workspace.name.localeCompare(b.workspace.name));
  }

  return {
    list: async () => counted(db, await db.select().from(workspaces).orderBy(asc(workspaces.createdAt), asc(workspaces.id))),
    listForUser,

    async openFor(person) {
      const mine = await listForUser(person.id);
      const known = await personOf(db, person.id);
      const started = mine.some(({ workspace }) => workspace.id === person.id);
      // Asked on every request, so nothing is written for someone who is as they were.
      if (started && known.name !== "Former user" && (!person.email || person.email === known.email)) return mine;
      await db.transaction(async (tx) => {
        await meet(tx, person);
        if (started) return;
        const createdAt = new Date();
        // Two first requests at once make one.
        await tx.insert(workspaces).values({ id: person.id, nameSealed: seal(person.name, secret), status: "active", ownerId: person.id, paidBy: "customer", createdAt }).onConflictDoNothing();
        await tx.insert(members).values({ workspaceId: person.id, userId: person.id, role: "owner", joinedAt: createdAt }).onConflictDoNothing();
      });
      return listForUser(person.id);
    },

    async get(id) {
      const [row] = await db.select().from(workspaces).where(eq(workspaces.id, id));
      return row ? one(db, row) : null;
    },

    create: ({ name, ownerId, paidBy = "customer" }) =>
      db.transaction(async (tx) => {
        const createdAt = new Date();
        const [row] = await tx.insert(workspaces).values({ id: shortId("wsp"), nameSealed: seal(workspaceName(name), secret), status: "active", ownerId, paidBy, createdAt }).returning();
        await tx.insert(members).values({ workspaceId: row!.id, userId: ownerId, role: "owner", joinedAt: createdAt });
        return one(tx, row!);
      }),

    async rename(id, name) {
      const [row] = await db.update(workspaces).set({ nameSealed: seal(workspaceName(name), secret) }).where(eq(workspaces.id, id)).returning();
      if (!row) throw new Error("No such workspace.");
      return one(db, row);
    },

    async setStatus(id, status) {
      const [row] = await db.update(workspaces).set({ status }).where(eq(workspaces.id, id)).returning();
      if (!row) throw new Error("No such workspace.");
      return one(db, row);
    },

    async listMembers(id) {
      const rows = await db.select({ member: members, person: people }).from(members).leftJoin(people, eq(people.userId, members.userId)).where(eq(members.workspaceId, id));
      return rows
        .map(({ member: row, person }): WorkspaceMember => ({ workspace_id: id, user_id: row.userId, ...(person ? identity.open(person.identitySealed, row.userId) : { name: "Former user", email: null }), role: row.role, joined_at: row.joinedAt.toISOString() }))
        .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.name.localeCompare(b.name));
    },

    setMemberRole: (id, userId, role) =>
      db.transaction(async (tx) => {
        await held(tx, id);
        const now = await roleIn(tx, id, userId);
        if (now === null) throw new Error("No such member.");
        if (now === "owner") throw new Error("The owner's role changes only by transferring the workspace.");
        if (role !== "admin" && role !== "member") throw new Error("A member can be made an admin or a member.");
        await tx.update(members).set({ role }).where(and(eq(members.workspaceId, id), eq(members.userId, userId)));
        return member(tx, id, userId);
      }),

    seat: (id, person, role) =>
      db.transaction(async (tx) => {
        const workspace = await held(tx, id);
        if (workspace.paidBy !== "instance") throw new Error("Only your team’s own workspaces take their people from the Team page.");
        await meet(tx, person);
        await tx.insert(members).values({ workspaceId: id, userId: person.id, role, joinedAt: new Date() }).onConflictDoUpdate({ target: [members.workspaceId, members.userId], set: role === "owner" ? { role, limitCredits: null } : { role } });
        return member(tx, id, person.id);
      }),

    removeMember: (id, userId) =>
      db.transaction(async (tx) => {
        const workspace = await held(tx, id);
        const role = await roleIn(tx, id, userId);
        if (role === null) throw new Error("No such member.");
        if (role === "owner") {
          const others = await tx.select({ userId: members.userId }).from(members).where(and(eq(members.workspaceId, id), eq(members.role, "owner"))).orderBy(asc(members.joinedAt));
          const next = workspace.paidBy === "instance" ? others.find((other) => other.userId !== userId) : undefined;
          if (!next) throw new Error("The owner can't leave a workspace without transferring it.");
          if (workspace.ownerId === userId) await tx.update(workspaces).set({ ownerId: next.userId }).where(eq(workspaces.id, id));
        }
        await tx.delete(members).where(and(eq(members.workspaceId, id), eq(members.userId, userId)));
      }),

    transferOwnership: (id, toUserId) =>
      db.transaction(async (tx) => {
        const workspace = await held(tx, id);
        if (workspace.paidBy === "instance") throw new Error("This workspace belongs to whoever runs this instance.");
        const role = await roleIn(tx, id, toUserId);
        if (role === null) throw new Error("No such member.");
        if (role === "owner") return one(tx, workspace);
        await tx.update(members).set({ role: "admin" }).where(and(eq(members.workspaceId, id), eq(members.userId, workspace.ownerId)));
        await tx.update(members).set({ role: "owner", limitCredits: null }).where(and(eq(members.workspaceId, id), eq(members.userId, toUserId)));
        const [row] = await tx.update(workspaces).set({ ownerId: toUserId }).where(eq(workspaces.id, id)).returning();
        return one(tx, row!);
      }),

    async listInvitations(id) {
      const rows = await invited().where(and(eq(invitations.workspaceId, id), eq(invitations.status, "pending"))).orderBy(desc(invitations.createdAt), desc(invitations.id));
      return Promise.all(rows.map((row) => shown(db, row)));
    },

    async listInvitationsForUser(userId) {
      const { emailHash } = await personOf(db, userId);
      if (!emailHash) return [];
      const rows = await invited().where(and(eq(invitations.emailHash, emailHash), eq(invitations.status, "pending"), gt(invitations.expiresAt, new Date())));
      return Promise.all(rows.map((row) => shown(db, row)));
    },

    async getInvitation(token) {
      const [row] = await invited().where(eq(invitations.tokenHash, hash("token", token)));
      return row ? shown(db, row) : null;
    },

    invite: (id, { email, role, invitedBy }) =>
      db.transaction(async (tx) => {
        const workspace = await held(tx, id);
        const address = invitedAddress(email);
        if (role !== "admin" && role !== "member") throw new Error("People are invited as an admin or a member.");
        const emailHash = address ? hash("email", address) : null;
        if (emailHash) {
          const there = await tx.select({ person: people }).from(members).innerJoin(people, eq(people.userId, members.userId)).where(eq(members.workspaceId, id));
          if (there.some(({ person }) => identity.open(person.identitySealed, person.userId).email?.toLowerCase() === address)) throw new Error("That person is already a member.");
        }
        const createdAt = new Date();
        const fresh = { role, invitedBy, createdAt, expiresAt: new Date(createdAt.getTime() + INVITATION_DAYS * DAY_MS) };
        // Asking again for the same address renews what is waiting, so an old link keeps working. A link for nobody in particular is a new one each time.
        const [renewed] = emailHash ? await tx.update(invitations).set(fresh).where(and(eq(invitations.workspaceId, id), eq(invitations.emailHash, emailHash), eq(invitations.status, "pending"))).returning() : [];
        if (renewed) return shown(tx, { invitation: renewed, workspace });
        const token = `join_${randomBytes(32).toString("base64url")}`;
        const [made] = await tx.insert(invitations).values({ id: shortId("inv"), workspaceId: id, ...fresh, emailSealed: address ? seal(address, secret) : null, emailHash, tokenHash: hash("token", token), tokenSealed: seal(token, secret), status: "pending" }).returning();
        return shown(tx, { invitation: made!, workspace });
      }),

    async revokeInvitation(id) {
      await db.update(invitations).set({ status: "revoked" }).where(and(eq(invitations.id, id), eq(invitations.status, "pending")));
    },

    acceptInvitation: (token, userId) =>
      db.transaction(async (tx) => {
        const row = await answer(tx, token, "accepted");
        // Whoever holds the link was sent it, so the address they signed in with is enough here, proven or not.
        const own = row.emailHash ? (await personOf(tx, userId)).email : null;
        if (row.emailHash && row.emailHash !== (own && hash("email", own.toLowerCase()))) {
          // Thrown inside the transaction, so the invitation is still waiting for whoever it is for.
          throw new Error(`This invitation is for ${row.emailSealed ? unseal<string>(row.emailSealed, secret) : "someone else"}. Sign in with that address, or ask ${(await personOf(tx, row.invitedBy)).name} for another link.`);
        }
        const workspace = await held(tx, row.workspaceId);
        await tx.insert(members).values({ workspaceId: workspace.id, userId, role: row.role, joinedAt: new Date() }).onConflictDoNothing();
        return { workspace: await one(tx, workspace), role: (await roleIn(tx, workspace.id, userId))! };
      }),

    async declineInvitation(token) {
      await answer(db, token, "declined");
    },

    openTeam: (owner) =>
      db.transaction(async (tx) => {
        const createdAt = new Date();
        const [made] = await tx.insert(workspaces).values({ id: FIRST_TEAM, nameSealed: seal("My team", secret), status: "active", ownerId: owner.id, paidBy: "instance", createdAt }).onConflictDoNothing().returning();
        if (!made) return;
        await meet(tx, owner);
        await tx.insert(members).values({ workspaceId: FIRST_TEAM, userId: owner.id, role: "owner", joinedAt: createdAt });
      }),

    async prove(userId, address) {
      const emailHash = address ? hash("email", address.toLowerCase()) : null;
      await db.insert(people).values({ userId, identitySealed: identity.seal({ name: "Former user", email: address }), emailHash, createdAt: new Date() }).onConflictDoUpdate({ target: people.userId, set: { emailHash } });
    },

    forget: (userId) =>
      db.transaction(async (tx) => {
        const gone: string[] = [];
        const owned = await tx.select().from(workspaces).where(eq(workspaces.ownerId, userId)).orderBy(asc(workspaces.id)).for("update");
        for (const workspace of owned) {
          const others = await tx.select({ userId: members.userId, role: members.role }).from(members).where(and(eq(members.workspaceId, workspace.id), ne(members.userId, userId))).orderBy(asc(members.joinedAt));
          if (workspace.paidBy === "customer") {
            if (others.length > 0) throw new NotAllowed("Hand over the workspaces you own first, or remove the people in them.");
            await tx.delete(workspaces).where(eq(workspaces.id, workspace.id));
            gone.push(workspace.id);
            continue;
          }
          const next = others.find((other) => other.role === "owner");
          if (next) await tx.update(workspaces).set({ ownerId: next.userId }).where(eq(workspaces.id, workspace.id));
        }
        await tx.delete(members).where(eq(members.userId, userId));
        await tx.delete(people).where(eq(people.userId, userId));
        return gone;
      }),
  };
}
