import "server-only";

import type { PersonInvitationRecord, PersonInvitationStore } from "@livepeer/api-client";
import { and, desc, eq, gt, inArray, isNull, lt, schema, sql, type Database } from "@livepeer/db";

const { personInvitations: invitations, personInvitationJoins: joins } = schema;

const record = (row: typeof invitations.$inferSelect): PersonInvitationRecord => ({
  id: row.id,
  label: row.label,
  tokenHash: row.tokenHash,
  maxUses: row.maxUses,
  used: row.used,
  invitedBy: row.invitedBy,
  createdAt: row.createdAt.toISOString(),
  expiresAt: row.expiresAt.getTime(),
  revokedAt: row.revokedAt?.toISOString() ?? null,
});

/**
 * Invitations for new people in Postgres. A place on a link is taken by one `UPDATE … RETURNING` that only
 * matches while the link has room, in the transaction that writes down who took it, so a link never admits
 * more people than it was made for.
 */
export function postgresPersonInvitationStore(db: Database): PersonInvitationStore {
  return {
    async insert(made) {
      await db.insert(invitations).values({ id: made.id, label: made.label, tokenHash: made.tokenHash, maxUses: made.maxUses, used: made.used, invitedBy: made.invitedBy, createdAt: new Date(made.createdAt), expiresAt: new Date(made.expiresAt), revokedAt: made.revokedAt ? new Date(made.revokedAt) : null });
    },
    async findByHash(tokenHash) {
      const [row] = await db.select().from(invitations).where(eq(invitations.tokenHash, tokenHash)).limit(1);
      return row ? record(row) : null;
    },
    async list(limit) {
      return (await db.select().from(invitations).orderBy(desc(invitations.createdAt), desc(invitations.id)).limit(limit)).map(record);
    },
    async joins(invitationIds) {
      if (invitationIds.length === 0) return [];
      const rows = await db.select().from(joins).where(inArray(joins.invitationId, invitationIds)).orderBy(desc(joins.joinedAt), joins.userId);
      return rows.map((row) => ({ invitationId: row.invitationId, userId: row.userId, joinedAt: row.joinedAt.toISOString() }));
    },
    async revoke(id, at) {
      const rows = await db.update(invitations).set({ revokedAt: new Date(at) }).where(and(eq(invitations.id, id), isNull(invitations.revokedAt))).returning({ id: invitations.id });
      return rows.length > 0;
    },
    redeem(id, userId, at) {
      return db.transaction(async (tx) => {
        const [before] = await tx.select({ userId: joins.userId }).from(joins).where(and(eq(joins.invitationId, id), eq(joins.userId, userId))).limit(1);
        if (before) return "already";
        const taken = await tx
          .update(invitations)
          .set({ used: sql`${invitations.used} + 1` })
          .where(and(eq(invitations.id, id), isNull(invitations.revokedAt), gt(invitations.expiresAt, new Date(at)), lt(invitations.used, invitations.maxUses)))
          .returning({ id: invitations.id });
        if (taken.length === 0) return "refused";
        const written = await tx.insert(joins).values({ invitationId: id, userId, joinedAt: new Date(at) }).onConflictDoNothing().returning({ userId: joins.userId });
        if (written.length > 0) return "joined";
        // The same person finished signing in twice at once, and the other was written first: one place, not two.
        await tx.update(invitations).set({ used: sql`${invitations.used} - 1` }).where(eq(invitations.id, id));
        return "already";
      });
    },
    async joined(userId) {
      const [row] = await db.select({ userId: joins.userId }).from(joins).where(eq(joins.userId, userId)).limit(1);
      return row !== undefined;
    },
    async deleteUser(userId) {
      return (await db.delete(joins).where(eq(joins.userId, userId)).returning({ userId: joins.userId })).length;
    },
  };
}
