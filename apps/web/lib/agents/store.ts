import "server-only";

import type { Audience } from "./audience";

/** The instance's own Studio among the apps that sign people in (`trusted.ts`). It is part of the instance to its people. */
export const STUDIO_APP_ID = "app_studio";

/** An agent's connection as the instance keeps it. Codes and tokens are only ever here as keyed hashes. */
export interface AgentRecord {
  id: string;
  userId: string;
  clientHash: string;
  name: string;
  redirectUri: string;
  codeHash: string | null;
  codeChallenge: string | null;
  codeExpiresAt: string | null;
  /** Null until the agent has redeemed its code. */
  refreshHash: string | null;
  previousHash: string | null;
  rotatedAt: string | null;
  createdAt: string;
  lastUsedAt: string;
  heldAt: string | null;
  /** The most it may spend in a calendar month, in credits. Null: no limit. */
  limitCredits: number | null;
  /** The most it may spend in a day (UTC), in credits. Null: no daily limit. */
  dailyLimitCredits: number | null;
  audience: Audience;
  /** The app an owner trusts that this was approved as, or null. */
  trustedAppId: string | null;
  /** Who signed in, kept only for a trusted app, which may read it. */
  person: { name: string; email: string | null } | null;
  /** The browser they signed in to a trusted app from. The connection ends when that session does. */
  browserSessionId: string | null;
  /** The workspace a trusted app is working in, or null for the person's own account. */
  workspaceId: string | null;
}

/** What a person changes of an agent's limits. One left out stays as it is, and null takes it away. */
export type LimitChange = Partial<Pick<AgentRecord, "limitCredits" | "dailyLimitCredits">>;

/**
 * Room for one thing an agent wants to make. `added` is false when a request under the same reference was already
 * counted. Without room, it says which limit it would pass: the month's when it would pass both, since that lasts longer.
 */
export type Reserved = { room: true; added: boolean } | { room: false; period: "day" | "month"; limit: number; left: number };

/** Where connections live. One method per thing the connections need of it, each one statement. */
export interface AgentStore {
  create(record: AgentRecord): Promise<void>;
  find(id: string): Promise<AgentRecord | null>;
  findByCode(codeHash: string): Promise<AgentRecord | null>;
  /** By its refresh token, or by the one before it. */
  findByRefresh(hash: string): Promise<AgentRecord | null>;
  /** Trades a code for a first refresh token. False when another request already did. */
  redeem(id: string, input: { codeHash: string; refreshHash: string; at: string }): Promise<boolean>;
  /** Replaces a refresh token, and marks the connection used as `touch` does. False when it is no longer the one named. */
  rotate(id: string, input: { from: string; to: string; at: string }): Promise<boolean>;
  /** Marks it used, and the browser it was signed in to from with it, which would otherwise lapse while an app is in use. */
  touch(id: string, at: string): Promise<void>;
  /** The instance's own Studio takes the browser it was signed in to from with it, so the two show one account. */
  setWorkspace(id: string, workspaceId: string | null): Promise<boolean>;
  /** A browser's session was replaced by a new sign-in: what was signed in to from it stays signed in. */
  moveBrowser(from: string, to: string): Promise<void>;
  /** A person's connected agents: never an approval that is still waiting for its agent, and never an owner's own app. */
  listForUser(userId: string): Promise<AgentRecord[]>;
  /** False when the person has no such agent. */
  setLimit(input: { id: string; userId: string; change: LimitChange }): Promise<boolean>;
  /** Counts something about to start, if both limits have room for it. Two at once never both take the last of it. */
  reserve(input: { id: string; ref: string; credits: number; month: string; day: string; at: string }): Promise<Reserved>;
  /** What was started under a reference, and what it counts for now. */
  count(input: { id: string; ref: string; generationId: string; credits: number; at: string }): Promise<void>;
  /** Whether something was already started under a reference. */
  counted(id: string, ref: string): Promise<boolean>;
  /** Stops counting something that never started. */
  release(id: string, ref: string): Promise<void>;
  /** What something took, once that is known. */
  settle(id: string, generationId: string, credits: number): Promise<void>;
  /** What each agent has counted since a moment, by its id. */
  spentSince(ids: string[], since: string): Promise<Map<string, number>>;
  setHeld(userId: string, at: string | null): Promise<void>;
  remove(by: { id: string; userId?: string } | { userId: string } | { userId: string; clientHash: string; browserSessionId: string | null; exceptId: string }): Promise<number>;
  /** Drops connections not used since `idleSince`, and approvals whose code ran out before `expiredBefore`. */
  sweep(input: { idleSince: string; expiredBefore: string }): Promise<void>;
}
