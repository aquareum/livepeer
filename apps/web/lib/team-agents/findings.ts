import "server-only";

import { randomBytes } from "node:crypto";

import type { AgentFinding, OperatorClient } from "@livepeer/api-client";
import { AGENT_CHANGES, PROPOSALS, PROPOSAL_CHANGES, madeInPublic, onItsOwn, permissionsWith, proposalInPublic } from "@livepeer/api-client/proposals";
import { and, desc, eq, gt, inArray, isNotNull, isNull, lte, schema, sql, type Database } from "@livepeer/db";

import { storeOver } from "../data/database";
import { operatorAudit } from "../operator-devices";
import { FAILED } from "../operator-devices/recording";
import { carryOut } from "../operator/carry-out";
import { buildOperatorClient } from "../operator/client";
import { operators } from "../operators";
import type { AgentFindingAccess, ProposedChange } from "../public-api/operations";
import { described, proposed } from "./proposals";
import { FindingRefused } from "./refused";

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
/** How long a proposal waits for someone. What was right a week ago may not be now. */
export const PROPOSAL_WAITS_MS = 7 * DAY_MS;

/**
 * Something a mail program or Slack would make a link of: a scheme, or a name with a dot and letters after it. A title
 * leaves the console in our own emails, and an agent can be talked into repeating a stranger's words.
 */
const ADDRESS = /:\/\/|[\p{L}\p{N}-]\.\p{L}{2,}/u;

/** One line of plain text: no control or direction characters. */
const line = (text: string): string => text.replace(/\s+/gu, " ").replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").trim();
/** Plain text that keeps its line breaks. */
const lines = (text: string): string => text.replace(/\r\n?|[\p{Zl}\p{Zp}]/gu, "\n").replace(/[^\P{C}\n\t]/gu, "").trim();

/** What a proposal asked for, for the record of changes: it names nobody, and says beside it what it was made to. */
const inPublic = ({ change, target, amount }: typeof findings.$inferSelect): string => (change ? proposalInPublic({ change, amount, ...(target ? { target } : {}) }) : "");

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/**
 * What the agents on the team found (`docs/team-agents.md`, section 7). `admin` holds the engine's admin token, and is
 * called only for a change an owner let the agent make itself.
 */
export function agentFindingsOver(db: Database, now: () => number, admin: () => Promise<OperatorClient>): AgentFindingAccess {
  type Row = typeof findings.$inferSelect;
  const changeOf = ({ change, target, amount }: Row): ProposedChange | null => (change && target ? { change, target, amount } : null);

  const shown = async (rows: Row[]): Promise<AgentFinding[]> => {
    const asking = rows.flatMap((row) => ((change) => (change ? [{ id: row.id, change: { ...change, decision: row.decision } }] : []))(changeOf(row)));
    const words = await described(asking.map(({ change }) => change));
    const proposals = new Map(asking.map(({ id }, index) => [id, words[index]]));
    const names = rows.some((row) => row.closedBy) ? new Map((await operators().operators()).map(({ user_id, name }) => [user_id, name])) : new Map<string, string>();
    return rows.map((row) => ({
      id: row.id,
      agent: row.agentName,
      by: row.byPerson ? "person" : "agent",
      title: row.title,
      detail: row.detail,
      created_at: row.createdAt.toISOString(),
      closed_at: row.closedAt?.toISOString() ?? null,
      closed_by: row.closedBy ? (names.get(row.closedBy) ?? null) : null,
      proposal: proposals.get(row.id) ?? null,
    }));
  };

  /** Ends the proposals nobody answered in time. */
  const expire = () => {
    const at = new Date(now());
    return db.update(findings).set({ closedAt: at, decision: "expired" }).where(and(isNull(findings.closedAt), isNotNull(findings.change), lte(findings.createdAt, new Date(at.getTime() - PROPOSAL_WAITS_MS))));
  };

  /**
   * Whether an agent makes a change itself (`docs/team-agents.md`, section 11): an owner let it, it is within the day's
   * limit, and it didn't do the same a short while ago. Someone may have put that back, so the second time it asks.
   * Stuck jobs go through `operator_cancel_job`, which has a limit of its own.
   */
  const itself = async (tx: Transaction, agentId: string, limit: number, { change, target, amount }: ProposedChange, at: number): Promise<boolean> => {
    const { kind } = PROPOSALS[change];
    if (limit === 0 || kind === "jobs" || kind === null) return false;
    const made = await tx.select({ change: findings.change, target: findings.target, amount: findings.amount, createdAt: findings.createdAt }).from(findings)
      .where(and(eq(findings.agentId, agentId), eq(findings.decision, "made"), inArray(findings.change, PROPOSAL_CHANGES.filter((entry) => PROPOSALS[entry].kind === kind)), gt(findings.createdAt, new Date(at - PROPOSAL_WAITS_MS))));
    if (made.some((entry) => entry.change === change && entry.target === target)) return false;
    const each = (of: { amount: number | null }) => (kind === "credit" ? (of.amount ?? 0) : 1);
    const used = made.filter(({ createdAt }) => createdAt.getTime() > at - DAY_MS).reduce((sum, entry) => sum + each(entry), 0);
    return used + each({ amount }) <= limit;
  };

  return {
    async list(which) {
      await expire();
      return shown(await db.select().from(findings).where(which === "open" ? isNull(findings.closedAt) : which === "closed" ? isNotNull(findings.closedAt) : undefined).orderBy(desc(findings.createdAt), desc(findings.id)).limit(LISTED));
    },

    async post(agentId, typed, asked) {
      const title = line(typed.title);
      const detail = lines(typed.detail);
      if (!title || title.length > TITLE_MAX) throw new FindingRefused(`title is one line of up to ${TITLE_MAX} characters.`, "invalid_finding");
      if (ADDRESS.test(title)) throw new FindingRefused("title can't hold a web address or anything that looks like one. Put it in detail.", "invalid_finding");
      if (!detail || detail.length > DETAIL_MAX) throw new FindingRefused(`detail is up to ${DETAIL_MAX} characters.`, "invalid_finding");
      // Some are only ever a person's to ask for. An agent is told what it may propose, as for a change there isn't.
      if (asked && !AGENT_CHANGES.some((entry) => entry === asked.change)) throw new FindingRefused(`change is one of ${AGENT_CHANGES.join(", ")}.`, "invalid_proposal");
      const change = asked && (await proposed(asked.client, asked));
      await expire();
      const at = now();
      const row = await db.transaction(async (tx) => {
        // Posts wait for each other, so two at once can't both be the last one allowed or say the same thing.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('team_agent_findings'))`);
        const [agent] = await tx.select({ name: agents.name, permissions: agents.permissions }).from(agents).where(eq(agents.id, agentId));
        if (!agent) return null;
        const permissions = permissionsWith(agent.permissions);
        if (change && permissions.find(({ kind }) => kind === PROPOSALS[change.change].kind)?.mode === "never") throw new FindingRefused("An owner decided you never propose this. Tell the team what is wrong, without a change.", "change_not_allowed");
        const open = await tx.select({ agentId: findings.agentId, title: findings.title }).from(findings).where(isNull(findings.closedAt));
        if (open.some((finding) => finding.title.toLowerCase() === title.toLowerCase())) throw new FindingRefused("The team has this already, and it is still open. Post again only when something else is wrong.", "already_reported");
        if (change) {
          const [same] = await tx.select({ closedAt: findings.closedAt }).from(findings).where(and(eq(findings.change, change.change), eq(findings.target, change.target), sql`(${findings.closedAt} is null or (${findings.decision} = 'declined' and ${gt(findings.closedAt, new Date(at - PROPOSAL_WAITS_MS))}))`)).orderBy(sql`${findings.closedAt} asc nulls first`).limit(1);
          if (same && !same.closedAt) throw new FindingRefused("This change is proposed already, and the team hasn't answered yet.", "already_reported");
          if (same) throw new FindingRefused("The team declined this change in the last 7 days. Don't propose it again.", "declined_before");
        }
        const own = change !== undefined && (await itself(tx, agentId, onItsOwn(permissions, PROPOSALS[change.change].kind), change, at));
        const today = await tx.select({ id: findings.id }).from(findings).where(and(eq(findings.agentId, agentId), gt(findings.createdAt, new Date(at - DAY_MS)), sql`${findings.decision} is distinct from 'made'`));
        if (!own && today.length >= FINDINGS_PER_DAY) throw new FindingRefused(`An agent posts up to ${FINDINGS_PER_DAY} findings in 24 hours. Wait, and put what is related in one.`, "finding_limit");
        if (!own && open.filter((finding) => finding.agentId === agentId).length >= MAX_OPEN_FINDINGS) throw new FindingRefused(`You have ${MAX_OPEN_FINDINGS} findings open. Someone on the team has to close some first.`, "finding_limit");
        await tx.delete(findings).where(lte(findings.closedAt, new Date(at - KEEP_CLOSED_MS)));
        const [made] = await tx.insert(findings).values({ id: `fnd_${randomBytes(9).toString("base64url")}`, agentId, agentName: agent.name, title, detail, createdAt: new Date(at), ...change, ...(own ? { closedAt: new Date(at), decision: "made" as const } : {}) }).returning();
        return made ?? null;
      });
      if (!row) return null;
      if (row.decision !== "made" || !change) return (await shown([row]))[0] ?? null;
      // Counted before it is made. One that doesn't go through waits for a person instead, who sees why it was wanted.
      const done = await carryOut(await admin(), change, row.id);
      const [ended = row] = done.ok ? [row] : await db.update(findings).set(done.gone ? { decision: "expired" } : { closedAt: null, decision: null }).where(eq(findings.id, row.id)).returning();
      await operatorAudit().write("change", { userId: agentId, name: row.agentName, deviceId: null, deviceName: null }, { operation: "agent_change", target: change.target, detail: done.ok ? madeInPublic(change) : `${FAILED}${proposalInPublic(change)}` });
      return (await shown([ended]))[0] ?? null;
    },

    async request(actor, { change, target, amount }, detail, id) {
      await expire();
      const at = now();
      const row = await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('team_agent_findings'))`);
        const [same] = await tx.select({ id: findings.id }).from(findings).where(and(isNull(findings.closedAt), eq(findings.change, change), eq(findings.target, target))).limit(1);
        if (same) throw new FindingRefused("This was asked for already, and nobody has answered yet.", "already_reported");
        const today = await tx.select({ id: findings.id }).from(findings).where(and(eq(findings.agentId, actor.userId), eq(findings.byPerson, true), gt(findings.createdAt, new Date(at - DAY_MS))));
        if (today.length >= FINDINGS_PER_DAY) throw new FindingRefused(`You can ask for up to ${FINDINGS_PER_DAY} changes a day.`, "finding_limit");
        const [made] = await tx.insert(findings).values({ id, agentId: actor.userId, agentName: line(actor.name), byPerson: true, title: "Asked in Chat", detail: lines(detail).slice(0, DETAIL_MAX), createdAt: new Date(at), change, target, amount }).returning();
        return made;
      });
      return (await shown(row ? [row] : []))[0] as AgentFinding;
    },

    async close(actor, id) {
      const [closed] = await db.update(findings).set({ closedAt: new Date(now()), closedBy: actor.userId, decision: sql`case when ${findings.change} is null then null else 'declined' end` }).where(and(eq(findings.id, id), isNull(findings.closedAt))).returning();
      if (closed) {
        await operatorAudit().write("change", { ...actor, deviceId: null, deviceName: null }, closed.change ? { operation: "decline_proposal", target: closed.target ?? id, detail: `${closed.agentName}: declined to ${inPublic(closed)}` } : { operation: "operator_close_finding", target: id, detail: `${closed.agentName}: ${closed.title}` });
        return (await shown([closed]))[0] ?? null;
      }
      return (await shown(await db.select().from(findings).where(eq(findings.id, id))))[0] ?? null;
    },

    async find(id) {
      await expire();
      return (await shown(await db.select().from(findings).where(eq(findings.id, id))))[0] ?? null;
    },

    async approve(actor, id, client) {
      await expire();
      // Taken before it is carried out, so two people pressing at once make the change once.
      const [taken] = await db.update(findings).set({ closedAt: new Date(now()), closedBy: actor.userId, decision: "approved" }).where(and(eq(findings.id, id), isNull(findings.closedAt), isNotNull(findings.change))).returning();
      const change = taken && changeOf(taken);
      if (!taken || !change) return { ok: false, error: "This is answered already, or it waited too long. Nothing was changed." };
      const done = await carryOut(client, change, id);
      // One that didn't go through waits again, unless there is nothing left to change. Trying it twice is safe: credit is added once for one proposal.
      if (!done.ok) await db.update(findings).set(done.gone ? { closedBy: null, decision: "expired" } : { closedAt: null, closedBy: null, decision: null }).where(eq(findings.id, id));
      const wrote = `${taken.agentName}: approved to ${inPublic(taken)}`;
      await operatorAudit().write("change", { ...actor, deviceId: null, deviceName: null }, { operation: "operator_approve_proposal", target: change.target, detail: done.ok ? wrote : `${FAILED}${wrote}` });
      return done.ok ? { ok: true, finding: (await shown([taken]))[0] as AgentFinding } : { ok: false, error: done.error };
    },
  };
}

export const agentFindings = storeOver((db) => agentFindingsOver(db, () => Date.now(), buildOperatorClient));
