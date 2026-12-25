import "server-only";

import type { Audience } from "./audience";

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
  audience: Audience;
  /** The app an owner trusts that this was approved as, or null. */
  trustedAppId: string | null;
  /** Who signed in, kept only for a trusted app, which may read it. */
  person: { name: string; email: string | null } | null;
}

/** Room for one thing an agent wants to make. `added` is false when a request under the same reference was already counted. */
export type Reserved = { room: true; added: boolean } | { room: false; left: number };

/** Where connections live. One method per thing the connections need of it, each one statement. */
export interface AgentStore {
  create(record: AgentRecord): Promise<void>;
  find(id: string): Promise<AgentRecord | null>;
  findByCode(codeHash: string): Promise<AgentRecord | null>;
  /** By its refresh token, or by the one before it. */
  findByRefresh(hash: string): Promise<AgentRecord | null>;
  /** Trades a code for a first refresh token. False when another request already did. */
  redeem(id: string, input: { codeHash: string; refreshHash: string; at: string }): Promise<boolean>;
  /** Replaces a refresh token. False when it is no longer the one named. */
  rotate(id: string, input: { from: string; to: string; at: string }): Promise<boolean>;
  touch(id: string, at: string): Promise<void>;
  /** A person's connected agents: never an approval that is still waiting for its agent. */
  listForUser(userId: string): Promise<AgentRecord[]>;
  /** Null takes the limit away. False when the person has no such agent. */
  setLimit(input: { id: string; userId: string; credits: number | null }): Promise<boolean>;
  /** Counts something about to start, if the limit has room for it. Two at once never both take the last of it. */
  reserve(input: { id: string; ref: string; credits: number; since: string; at: string }): Promise<Reserved>;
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
  remove(by: { id: string; userId?: string } | { userId: string } | { userId: string; clientHash: string; exceptId: string }): Promise<number>;
  /** Drops connections not used since `idleSince`, and approvals whose code ran out before `expiredBefore`. */
  sweep(input: { idleSince: string; expiredBefore: string }): Promise<void>;
}
