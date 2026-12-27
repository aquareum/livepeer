import "server-only";

import { and, eq, gte, inArray, isNotNull, isNull, lte, ne, or, schema, sql, type Database } from "@livepeer/db";

import { identitySeal } from "../data/identity";
import { STUDIO_APP_ID, type AgentRecord, type AgentStore } from "./store";

const { agentConnections: agents, agentSpending: spending, browserSessions: browsers } = schema;

const total = sql<number>`coalesce(sum(${spending.credits}), 0)`.mapWith(Number);

const date = (value: string | null) => (value ? new Date(value) : null);

/** Connected agents in Postgres, a row each. A trusted app's person is sealed with the session secret, as in every other table. */
export function postgresAgentStore(db: Database, secret: string): AgentStore {
  const identity = identitySeal(secret);
  const record = ({ identitySealed, ...row }: typeof agents.$inferSelect): AgentRecord => ({
    ...row,
    codeExpiresAt: row.codeExpiresAt?.toISOString() ?? null,
    rotatedAt: row.rotatedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt.toISOString(),
    heldAt: row.heldAt?.toISOString() ?? null,
    person: identitySealed === null ? null : identity.open(identitySealed, row.userId),
  });
  const one = async (where: ReturnType<typeof eq> | ReturnType<typeof or>) => {
    const [row] = await db.select().from(agents).where(where).limit(1);
    return row ? record(row) : null;
  };
  /** Someone using an owner's app is using the browser they signed in from, though it never opens the instance. */
  const browserUsed = async (id: string | null | undefined, at: string) => {
    if (id) await db.update(browsers).set({ lastUsedAt: new Date(at) }).where(eq(browsers.id, id));
  };
  return {
    async create({ person, ...agent }) {
      await db.insert(agents).values({ ...agent, identitySealed: person && identity.seal(person), codeExpiresAt: date(agent.codeExpiresAt), rotatedAt: date(agent.rotatedAt), createdAt: new Date(agent.createdAt), lastUsedAt: new Date(agent.lastUsedAt), heldAt: date(agent.heldAt) });
    },
    find: (id) => one(eq(agents.id, id)),
    findByCode: (codeHash) => one(eq(agents.codeHash, codeHash)),
    findByRefresh: (hash) => one(or(eq(agents.refreshHash, hash), eq(agents.previousHash, hash))),
    async redeem(id, { codeHash, refreshHash, at }) {
      const rows = await db.update(agents).set({ codeHash: null, codeChallenge: null, codeExpiresAt: null, refreshHash, rotatedAt: new Date(at), lastUsedAt: new Date(at) }).where(and(eq(agents.id, id), eq(agents.codeHash, codeHash))).returning({ id: agents.id });
      return rows.length > 0;
    },
    async rotate(id, { from, to, at }) {
      const rows = await db.update(agents).set({ refreshHash: to, previousHash: from, rotatedAt: new Date(at), lastUsedAt: new Date(at) }).where(and(eq(agents.id, id), eq(agents.refreshHash, from))).returning({ browser: agents.browserSessionId });
      await browserUsed(rows[0]?.browser, at);
      return rows.length > 0;
    },
    async touch(id, at) {
      const [row] = await db.update(agents).set({ lastUsedAt: new Date(at) }).where(eq(agents.id, id)).returning({ browser: agents.browserSessionId });
      await browserUsed(row?.browser, at);
    },
    async setWorkspace(id, workspaceId) {
      const [row] = await db.update(agents).set({ workspaceId }).where(eq(agents.id, id)).returning({ app: agents.trustedAppId, browser: agents.browserSessionId });
      if (row?.browser && row.app === STUDIO_APP_ID) await db.update(browsers).set({ workspaceId }).where(eq(browsers.id, row.browser));
      return row !== undefined;
    },
    async moveBrowser(from, to) {
      await db.update(agents).set({ browserSessionId: to }).where(eq(agents.browserSessionId, from));
      const [browser] = await db.select({ workspaceId: browsers.workspaceId }).from(browsers).where(eq(browsers.id, to)).limit(1);
      if (browser) await db.update(agents).set(browser).where(and(eq(agents.browserSessionId, to), eq(agents.trustedAppId, STUDIO_APP_ID)));
    },
    async listForUser(userId) {
      return (await db.select().from(agents).where(and(eq(agents.userId, userId), isNotNull(agents.refreshHash), isNull(agents.trustedAppId)))).map(record);
    },
    async setLimit({ id, userId, change }) {
      return (await db.update(agents).set(change).where(and(eq(agents.id, id), eq(agents.userId, userId))).returning({ id: agents.id })).length > 0;
    },
    async reserve({ id, ref, credits, month, day, at }) {
      return db.transaction(async (tx) => {
        // Holding the agent's row makes its other requests wait, so what is added up here is still so when it is written.
        const [agent] = await tx.select({ month: agents.limitCredits, day: agents.dailyLimitCredits }).from(agents).where(eq(agents.id, id)).for("update");
        if (!agent) return { room: false, period: "month", limit: 0, left: 0 };
        const [already] = await tx.select().from(spending).where(and(eq(spending.agentId, id), eq(spending.ref, ref)));
        if (already?.generationId) return { room: true, added: false };
        for (const [period, limit, since] of [["month", agent.month, month], ["day", agent.day, day]] as const) {
          if (limit === null) continue;
          const [others] = await tx.select({ credits: total }).from(spending).where(and(eq(spending.agentId, id), ne(spending.ref, ref), gte(spending.createdAt, new Date(since))));
          const spent = others?.credits ?? 0;
          if (spent + credits > limit) return { room: false, period, limit, left: Math.max(0, limit - spent) };
        }
        await tx.insert(spending).values({ agentId: id, ref, credits, createdAt: new Date(at) }).onConflictDoUpdate({ target: [spending.agentId, spending.ref], set: { credits, createdAt: new Date(at) } });
        return { room: true, added: !already };
      });
    },
    async count({ id, ref, generationId, credits, at }) {
      await db.insert(spending).values({ agentId: id, ref, generationId, credits, createdAt: new Date(at) }).onConflictDoUpdate({ target: [spending.agentId, spending.ref], set: { generationId, credits } });
    },
    async counted(id, ref) {
      return (await db.select({ ref: spending.ref }).from(spending).where(and(eq(spending.agentId, id), eq(spending.ref, ref), isNotNull(spending.generationId)))).length > 0;
    },
    async release(id, ref) {
      await db.delete(spending).where(and(eq(spending.agentId, id), eq(spending.ref, ref), isNull(spending.generationId)));
    },
    async settle(id, generationId, credits) {
      await db.update(spending).set({ credits }).where(and(eq(spending.agentId, id), eq(spending.generationId, generationId)));
    },
    async spentSince(ids, since) {
      if (ids.length === 0) return new Map();
      const rows = await db.select({ id: spending.agentId, credits: total }).from(spending).where(and(inArray(spending.agentId, ids), gte(spending.createdAt, new Date(since)))).groupBy(spending.agentId);
      return new Map(rows.map(({ id, credits }) => [id, credits]));
    },
    async setHeld(userId, at) {
      await db.update(agents).set({ heldAt: date(at) }).where(eq(agents.userId, userId));
    },
    async remove(by) {
      const which = "clientHash" in by ? and(eq(agents.userId, by.userId), eq(agents.clientHash, by.clientHash), by.browserSessionId === null ? isNull(agents.browserSessionId) : eq(agents.browserSessionId, by.browserSessionId), ne(agents.id, by.exceptId)) : "id" in by ? and(eq(agents.id, by.id), by.userId ? eq(agents.userId, by.userId) : undefined) : eq(agents.userId, by.userId);
      return (await db.delete(agents).where(which).returning({ id: agents.id })).length;
    },
    async sweep({ idleSince, expiredBefore }) {
      await db.delete(agents).where(or(lte(agents.lastUsedAt, new Date(idleSince)), and(isNull(agents.refreshHash), lte(agents.codeExpiresAt, new Date(expiredBefore)))));
    },
  };
}
