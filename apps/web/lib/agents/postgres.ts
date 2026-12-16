import "server-only";

import { and, eq, isNotNull, isNull, lte, ne, or, schema, type Database } from "@livepeer/db";

import type { AgentRecord, AgentStore } from "./store";

const { agentConnections: agents } = schema;

const date = (value: string | null) => (value ? new Date(value) : null);

const record = (row: typeof agents.$inferSelect): AgentRecord => ({
  ...row,
  codeExpiresAt: row.codeExpiresAt?.toISOString() ?? null,
  rotatedAt: row.rotatedAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
  lastUsedAt: row.lastUsedAt.toISOString(),
  heldAt: row.heldAt?.toISOString() ?? null,
});

/** Connected agents in Postgres, a row each. */
export function postgresAgentStore(db: Database): AgentStore {
  const one = async (where: ReturnType<typeof eq> | ReturnType<typeof or>) => {
    const [row] = await db.select().from(agents).where(where).limit(1);
    return row ? record(row) : null;
  };
  return {
    async create(agent) {
      await db.insert(agents).values({ ...agent, codeExpiresAt: date(agent.codeExpiresAt), rotatedAt: date(agent.rotatedAt), createdAt: new Date(agent.createdAt), lastUsedAt: new Date(agent.lastUsedAt), heldAt: date(agent.heldAt) });
    },
    find: (id) => one(eq(agents.id, id)),
    findByCode: (codeHash) => one(eq(agents.codeHash, codeHash)),
    findByRefresh: (hash) => one(or(eq(agents.refreshHash, hash), eq(agents.previousHash, hash))),
    async redeem(id, { codeHash, refreshHash, at }) {
      const rows = await db.update(agents).set({ codeHash: null, codeChallenge: null, codeExpiresAt: null, refreshHash, rotatedAt: new Date(at), lastUsedAt: new Date(at) }).where(and(eq(agents.id, id), eq(agents.codeHash, codeHash))).returning({ id: agents.id });
      return rows.length > 0;
    },
    async rotate(id, { from, to, at }) {
      const rows = await db.update(agents).set({ refreshHash: to, previousHash: from, rotatedAt: new Date(at), lastUsedAt: new Date(at) }).where(and(eq(agents.id, id), eq(agents.refreshHash, from))).returning({ id: agents.id });
      return rows.length > 0;
    },
    async touch(id, at) {
      await db.update(agents).set({ lastUsedAt: new Date(at) }).where(eq(agents.id, id));
    },
    async listForUser(userId) {
      return (await db.select().from(agents).where(and(eq(agents.userId, userId), isNotNull(agents.refreshHash)))).map(record);
    },
    async setHeld(userId, at) {
      await db.update(agents).set({ heldAt: date(at) }).where(eq(agents.userId, userId));
    },
    async remove(by) {
      const which = "clientHash" in by ? and(eq(agents.userId, by.userId), eq(agents.clientHash, by.clientHash), ne(agents.id, by.exceptId)) : "id" in by ? and(eq(agents.id, by.id), by.userId ? eq(agents.userId, by.userId) : undefined) : eq(agents.userId, by.userId);
      return (await db.delete(agents).where(which).returning({ id: agents.id })).length;
    },
    async sweep({ idleSince, expiredBefore }) {
      await db.delete(agents).where(or(lte(agents.lastUsedAt, new Date(idleSince)), and(isNull(agents.refreshHash), lte(agents.codeExpiresAt, new Date(expiredBefore)))));
    },
  };
}
