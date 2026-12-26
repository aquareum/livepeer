import "server-only";

import { randomBytes } from "node:crypto";

import type { AgentFinding } from "@livepeer/api-client";
import { and, desc, eq, gt, isNotNull, isNull, lte, schema, sql, type Database } from "@livepeer/db";

import { storeOver } from "../data/database";
import { operatorAudit } from "../operator-devices";
import { operators } from "../operators";
import type { AgentFindingAccess } from "../public-api/operations";

const { teamAgents: agents, teamAgentFindings: findings } = schema;

export const TITLE_MAX = 140;
export const DETAIL_MAX = 2000;
/** Findings one agent may post in a day. Each can be an email to everyone on the team. */
export const FINDINGS_PER_DAY = 10;
/** Findings one agent may have open. Past it nobody is reading them. */
export const MAX_OPEN_FINDINGS = 20;
const DAY_MS = 24 * 60 * 60_000;
/** How long a closed finding is kept. */
const KEEP_CLOSED_MS = 90 * DAY_MS;
const LISTED = 100;

/** A finding that isn't taken, in words for the agent, with the code its answer ends with. */
export class FindingRefused extends Error {
  readonly code: "invalid_finding" | "already_reported" | "finding_limit";
  constructor(message: string, code: FindingRefused["code"]) {
    super(message);
    this.name = "FindingRefused";
    this.code = code;
  }
}

/**
 * Something a mail program or Slack would make a link of: a scheme, or a name with a dot and letters after it. A title
 * leaves the console in our own emails, and an agent can be talked into repeating a stranger's words.
 */
const ADDRESS = /:\/\/|[\p{L}\p{N}-]\.\p{L}{2,}/u;

/** One line of plain text: no control or direction characters. */
const line = (text: string): string => text.replace(/\s+/gu, " ").replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").trim();
/** Plain text that keeps its line breaks. */
const lines = (text: string): string => text.replace(/\r\n?|[\p{Zl}\p{Zp}]/gu, "\n").replace(/[^\P{C}\n\t]/gu, "").trim();

/** What the agents on the team found (`docs/team-agents.md`, section 7). */
function agentFindingsOver(db: Database, now: () => number): AgentFindingAccess {
  const shown = async (rows: Array<typeof findings.$inferSelect>): Promise<AgentFinding[]> => {
    const names = rows.some((row) => row.closedBy) ? new Map((await operators().operators()).map(({ user_id, name }) => [user_id, name])) : new Map<string, string>();
    return rows.map((row) => ({
      id: row.id,
      agent: row.agentName,
      title: row.title,
      detail: row.detail,
      created_at: row.createdAt.toISOString(),
      closed_at: row.closedAt?.toISOString() ?? null,
      closed_by: row.closedBy ? (names.get(row.closedBy) ?? null) : null,
    }));
  };

  return {
    async list(which) {
      return shown(await db.select().from(findings).where(which === "open" ? isNull(findings.closedAt) : which === "closed" ? isNotNull(findings.closedAt) : undefined).orderBy(desc(findings.createdAt), desc(findings.id)).limit(LISTED));
    },

    async post(agentId, typed) {
      const title = line(typed.title);
      const detail = lines(typed.detail);
      if (!title || title.length > TITLE_MAX) throw new FindingRefused(`title is one line of up to ${TITLE_MAX} characters.`, "invalid_finding");
      if (ADDRESS.test(title)) throw new FindingRefused("title can't hold a web address or anything that looks like one. Put it in detail.", "invalid_finding");
      if (!detail || detail.length > DETAIL_MAX) throw new FindingRefused(`detail is up to ${DETAIL_MAX} characters.`, "invalid_finding");
      const at = now();
      const row = await db.transaction(async (tx) => {
        // Posts wait for each other, so two at once can't both be the last one allowed or say the same thing.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('team_agent_findings'))`);
        const [agent] = await tx.select({ name: agents.name }).from(agents).where(eq(agents.id, agentId));
        if (!agent) return null;
        const open = await tx.select({ agentId: findings.agentId, title: findings.title }).from(findings).where(isNull(findings.closedAt));
        if (open.some((finding) => finding.title.toLowerCase() === title.toLowerCase())) throw new FindingRefused("The team has this already, and it is still open. Post again only when something else is wrong.", "already_reported");
        const today = await tx.select({ id: findings.id }).from(findings).where(and(eq(findings.agentId, agentId), gt(findings.createdAt, new Date(at - DAY_MS))));
        if (today.length >= FINDINGS_PER_DAY) throw new FindingRefused(`An agent posts up to ${FINDINGS_PER_DAY} findings in 24 hours. Wait, and put what is related in one.`, "finding_limit");
        if (open.filter((finding) => finding.agentId === agentId).length >= MAX_OPEN_FINDINGS) throw new FindingRefused(`You have ${MAX_OPEN_FINDINGS} findings open. Someone on the team has to close some first.`, "finding_limit");
        await tx.delete(findings).where(lte(findings.closedAt, new Date(at - KEEP_CLOSED_MS)));
        const [made] = await tx.insert(findings).values({ id: `fnd_${randomBytes(9).toString("base64url")}`, agentId, agentName: agent.name, title, detail, createdAt: new Date(at) }).returning();
        return made ?? null;
      });
      return row ? ((await shown([row]))[0] ?? null) : null;
    },

    async close(actor, id) {
      const [closed] = await db.update(findings).set({ closedAt: new Date(now()), closedBy: actor.userId }).where(and(eq(findings.id, id), isNull(findings.closedAt))).returning();
      if (closed) {
        await operatorAudit().write("change", { ...actor, deviceId: null, deviceName: null }, { operation: "operator_close_finding", target: id, detail: `${closed.agentName}: ${closed.title}` });
        return (await shown([closed]))[0] ?? null;
      }
      return (await shown(await db.select().from(findings).where(eq(findings.id, id))))[0] ?? null;
    },
  };
}

export const agentFindings = storeOver((db) => agentFindingsOver(db, () => Date.now()));
