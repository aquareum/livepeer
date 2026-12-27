import "server-only";

import { and, eq, gt, lte, schema, type Database } from "@livepeer/db";

import { seal, unseal } from "../auth/seal";
import { sessionSecret } from "../auth/secret";
import { storeOver } from "../data/database";

const { pausedChanges: rows } = schema;

/** How long a paused change waits for its person to confirm, and how long a confirmed one waits to be carried out. */
export const PAUSE_MINUTES = 5;
/** How far the provider's clock may run behind this one before a sign-in is taken to be older than the change. */
const CLOCK_SLACK_SECONDS = 60;

/**
 * Where a paused change stands: `waiting` for its person to confirm at the identity provider, `confirmed`
 * once they have, `cancelled` when they came back without confirming, `late` when they took too long.
 */
export type PausedState = "waiting" | "confirmed" | "cancelled" | "late";

export interface PausedChange {
  /** Which change, by its name in the console's list (`lib/operator/change.ts`). */
  name: string;
  /** What it was asked with. */
  args: unknown[];
  /** The console page it was asked from, where its person returns. */
  page: string;
  state: PausedState;
  /** When it was asked for, in milliseconds: which change this is, among those a session has asked for. */
  asked: number;
}

/**
 * The changes operators asked for when their sign-in was too old, kept while they confirm
 * (`docs/sign-in-keycloak.md`, "Asking again at the moment of a change"). A browser session has at most one,
 * it belongs to the person who asked, and it is carried out once or not at all.
 */
export interface PausedChanges {
  /** Keeps a change for the session that asked, in place of any it already had. */
  pause(input: { sessionId: string; userId: string; name: string; args: unknown[]; page: string }): Promise<void>;
  /**
   * A sign-in has replaced session `from` with session `to`. The change moves to the new session when the
   * same person signed in, and is forgotten when someone else did. It is `confirmed` only if it was still
   * waiting, in time, and the provider's sign-in is not older than the change.
   */
  signedIn(input: { from: string; to: string; userId: string; authenticatedAt: number | null }): Promise<void>;
  /** Its person confirmed it was them without leaving the page. False when that change isn't the one waiting any more, or is late. */
  confirm(input: { sessionId: string; userId: string; asked: number }): Promise<boolean>;
  /** The sign-in came back without one. Answers the page to return to, when a change was waiting. */
  cancel(sessionId: string): Promise<string | null>;
  /** What the session's pages should show. A confirmed change that has waited too long reads as `late`. */
  peek(sessionId: string): Promise<PausedChange | null>;
  /** Hands over a confirmed change to be carried out, and forgets it. Null the second time, and when it is late. */
  take(sessionId: string, userId: string): Promise<PausedChange | null>;
  /** Forgets the session's change. */
  drop(sessionId: string): Promise<void>;
}

export function pausedChangesOver(db: Database, secret: string, now: () => number = () => Date.now()): PausedChanges {
  const until = () => new Date(now() + PAUSE_MINUTES * 60_000);
  const open = (row: typeof rows.$inferSelect, state: PausedState = row.state): PausedChange | null => {
    const asked = unseal<{ args?: unknown; page?: unknown }>(row.askedSealed, secret);
    return asked && Array.isArray(asked.args) && typeof asked.page === "string" ? { name: row.name, args: asked.args, page: asked.page, state, asked: row.createdAt.getTime() } : null;
  };
  const find = async (sessionId: string) => (await db.select().from(rows).where(eq(rows.sessionId, sessionId)).limit(1))[0] ?? null;
  const drop = async (sessionId: string) => {
    await db.delete(rows).where(eq(rows.sessionId, sessionId));
  };

  return {
    async pause({ sessionId, userId, name, args, page }) {
      // Anything left behind by a browser that never came back goes here, so the table stays a few rows long.
      await db.delete(rows).where(lte(rows.expiresAt, new Date(now() - 3_600_000)));
      const values = { userId, name, askedSealed: seal({ args, page }, secret), state: "waiting" as const, createdAt: new Date(now()), expiresAt: until() };
      await db.insert(rows).values({ sessionId, ...values }).onConflictDoUpdate({ target: rows.sessionId, set: values });
    },
    async signedIn({ from, to, userId, authenticatedAt }) {
      const row = await find(from);
      if (!row) return;
      if (row.userId !== userId || row.state !== "waiting") return drop(from);
      const asked = row.createdAt.getTime() / 1000;
      const state: PausedState = row.expiresAt.getTime() <= now() ? "late" : authenticatedAt !== null && authenticatedAt < asked - CLOCK_SLACK_SECONDS ? "cancelled" : "confirmed";
      await drop(to);
      await db.update(rows).set({ sessionId: to, state, expiresAt: until() }).where(eq(rows.sessionId, from));
    },
    async confirm({ sessionId, userId, asked }) {
      const made = await db
        .update(rows)
        .set({ state: "confirmed", expiresAt: until() })
        .where(and(eq(rows.sessionId, sessionId), eq(rows.userId, userId), eq(rows.state, "waiting"), eq(rows.createdAt, new Date(asked)), gt(rows.expiresAt, new Date(now()))))
        .returning({ sessionId: rows.sessionId });
      return made.length > 0;
    },
    async cancel(sessionId) {
      const [row] = await db.update(rows).set({ state: "cancelled", expiresAt: until() }).where(and(eq(rows.sessionId, sessionId), eq(rows.state, "waiting"))).returning();
      return (row && open(row)?.page) ?? null;
    },
    async peek(sessionId) {
      const row = await find(sessionId);
      if (!row) return null;
      const expired = row.expiresAt.getTime() <= now();
      if (expired && row.state !== "confirmed") {
        await drop(sessionId);
        return null;
      }
      return open(row, expired ? "late" : row.state);
    },
    async take(sessionId, userId) {
      const [row] = await db.delete(rows).where(and(eq(rows.sessionId, sessionId), eq(rows.userId, userId), eq(rows.state, "confirmed"), gt(rows.expiresAt, new Date(now())))).returning();
      return row ? open(row) : null;
    },
    drop,
  };
}

const store = storeOver(pausedChangesOver);

export function pausedChanges(): PausedChanges {
  return store(sessionSecret());
}
