import "server-only";

import { createHmac, randomBytes } from "node:crypto";

import type { NewTeamAgent, AgentPermission, TeamAgent, TeamAgentKeyDays } from "@livepeer/api-client";
import { PERMISSIONS, permissionWords, permissionsWith } from "@livepeer/api-client/proposals";
import { and, count, desc, eq, isNull, lte, or, schema, type Database } from "@livepeer/db";

import { sessionSecret } from "../auth/secret";
import { storeOver } from "../data/database";
import { operatorAudit } from "../operator-devices";
import { operators } from "../operators";
import type { TeamAgentAccess } from "../public-api/operations";
import { TEAM_AGENT_ID_PREFIX } from "./ids";

const { teamAgents: agents } = schema;

/** The key of an agent on the team starts with this, so one is never mistaken for a person's key and a leaked one is recognisable. */
export const TEAM_AGENT_TOKEN_PREFIX = "aqt_";

const MAX_NAME = 40;
/** More than any team would run. It keeps a script from filling the table. */
export const MAX_TEAM_AGENTS = 20;
/** "Last used" is written at most this often. */
const TOUCH_MS = 60_000;
const DAY_MS = 24 * 60 * 60_000;

/** An agent that can't be added as asked, in words for whoever asked. */
export class TeamAgentRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TeamAgentRefused";
  }
}

export interface TeamAgents extends TeamAgentAccess {
  /** The agent a key belongs to. Marks it used, unless the key is refused. */
  find(key: string): Promise<{ id: string; name: string; status: TeamAgent["status"]; permissions: AgentPermission[] } | null>;
}

/** Whether an agent's key is taken. One that is paused is said to be, whatever its key is. */
const statusOf = (row: { pausedAt: Date | null; expiresAt: Date | null }, now: number): TeamAgent["status"] => (row.pausedAt ? "paused" : row.expiresAt && row.expiresAt.getTime() <= now ? "expired" : "active");

/**
 * The agents an owner put on the team (`docs/team-agents.md`). A key is kept as an HMAC keyed with
 * SESSION_SECRET, as our other tokens are: the table alone opens nothing.
 */
function teamAgentsOver(db: Database, secret: string): TeamAgents {
  const newKey = () => `${TEAM_AGENT_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  const hash = (key: string) => createHmac("sha256", secret).update(key).digest("base64url");
  const wrote = (actor: { userId: string; name: string }, operation: string, target: string, detail: string) => operatorAudit().write("change", { ...actor, deviceId: null, deviceName: null }, { operation, target, detail });
  const shown = (row: typeof agents.$inferSelect, names: ReadonlyMap<string, string>): TeamAgent => ({
    id: row.id,
    name: row.name,
    status: statusOf(row, Date.now()),
    key_expires_at: row.expiresAt?.toISOString() ?? null,
    permissions: permissionsWith(row.permissions),
    added_by: names.get(row.addedBy) ?? null,
    created_at: row.createdAt.toISOString(),
    last_used_at: row.lastUsedAt?.toISOString() ?? null,
    last_refused: row.refusedOperation && row.refusedAt ? { operation: row.refusedOperation, at: row.refusedAt.toISOString() } : null,
  });
  const lasting = (days: TeamAgentKeyDays) => new Date(Date.now() + days * DAY_MS);
  const teamNames = async () => new Map((await operators().operators()).map(({ user_id, name }) => [user_id, name]));

  return {
    async list() {
      const [rows, names] = await Promise.all([db.select().from(agents).orderBy(desc(agents.createdAt), desc(agents.id)), teamNames()]);
      return rows.map((row) => shown(row, names));
    },
    async add(actor, typed, days): Promise<NewTeamAgent> {
      const name = typed.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").trim();
      if (!name || name.length > MAX_NAME) throw new TeamAgentRefused(`Give the agent a name of up to ${MAX_NAME} characters.`);
      const [held] = await db.select({ value: count() }).from(agents);
      if ((held?.value ?? 0) >= MAX_TEAM_AGENTS) throw new TeamAgentRefused(`A team has up to ${MAX_TEAM_AGENTS} agents. Remove one first.`);
      const key = newKey();
      const [row] = await db.insert(agents).values({ id: `${TEAM_AGENT_ID_PREFIX}${randomBytes(9).toString("base64url")}`, name, tokenHash: hash(key), expiresAt: lasting(days), addedBy: actor.userId, createdAt: new Date() }).returning();
      if (!row) throw new Error("The agent wasn't recorded.");
      await wrote(actor, "operator_add_team_agent", row.id, `${name}: key for ${days} days`);
      return { ...shown(row, await teamNames()), key };
    },
    async setPaused(actor, id, paused) {
      const [row] = await db.update(agents).set({ pausedAt: paused ? new Date() : null }).where(eq(agents.id, id)).returning();
      if (!row) return null;
      await wrote(actor, "operator_set_team_agent_status", id, `${row.name}: ${paused ? "paused" : "resumed"}`);
      return shown(row, await teamNames());
    },
    async setPermissions(actor, id, chosen) {
      const changed = await db.transaction(async (tx) => {
        // Held while it is read and written, so two owners choosing at once both count.
        const [held] = await tx.select({ permissions: agents.permissions }).from(agents).where(eq(agents.id, id)).for("update");
        if (!held) return null;
        const before = permissionsWith(held.permissions);
        const after = permissionsWith([...before, ...chosen]);
        const [row] = await tx.update(agents).set({ permissions: after }).where(eq(agents.id, id)).returning();
        return row ? { row, news: after.filter((permission, index) => permissionWords(permission) !== permissionWords(before[index] as AgentPermission)) } : null;
      });
      if (!changed) return null;
      const { row, news } = changed;
      if (news.length > 0) await wrote(actor, "operator_set_team_agent_permissions", id, `${row.name}: ${news.map((permission) => `${PERMISSIONS[permission.kind].label.toLowerCase()}: ${permissionWords(permission).toLowerCase()}`).join("; ")}`);
      return shown(row, await teamNames());
    },
    async replaceKey(actor, id, days) {
      const key = newKey();
      const [row] = await db.update(agents).set({ tokenHash: hash(key), expiresAt: lasting(days) }).where(eq(agents.id, id)).returning();
      if (!row) return null;
      await wrote(actor, "operator_replace_team_agent_key", id, `${row.name}: key for ${days} days`);
      return { ...shown(row, await teamNames()), key };
    },
    async remove(actor, id) {
      const [row] = await db.delete(agents).where(eq(agents.id, id)).returning();
      if (!row) return false;
      await wrote(actor, "operator_remove_team_agent", id, row.name);
      return true;
    },
    async noteRefused(id, operation) {
      await db.update(agents).set({ refusedOperation: operation, refusedAt: new Date() }).where(eq(agents.id, id));
    },
    async find(key) {
      const [row] = await db.select().from(agents).where(eq(agents.tokenHash, hash(key)));
      if (!row) return null;
      const now = Date.now();
      const status = statusOf(row, now);
      if (status === "active") {
        await db.update(agents).set({ lastUsedAt: new Date(now) }).where(and(eq(agents.id, row.id), or(isNull(agents.lastUsedAt), lte(agents.lastUsedAt, new Date(now - TOUCH_MS)))));
      }
      return { id: row.id, name: row.name, status, permissions: permissionsWith(row.permissions) };
    },
  };
}

const store = storeOver(teamAgentsOver);

export const teamAgents = (): TeamAgents => store(sessionSecret());
