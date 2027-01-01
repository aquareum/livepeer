import "server-only";

import type { LimitChange, SpendingStore } from "@livepeer/api-client";

import type { Audience } from "./audience";

/** The instance's own Studio among the apps that sign people in (`trusted.ts`). It is part of the instance to its people. */
export const STUDIO_APP_ID = "app_studio";
/** Livepeer Studio on people's own computers (`desktop-studio.ts`). */
export const DESKTOP_APP_ID = "app_desktop";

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

/** Where connections live. One method per thing the connections need of it, each one statement. */
export interface AgentStore extends SpendingStore {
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
  setHeld(userId: string, at: string | null): Promise<void>;
  remove(by: { id: string; userId?: string } | { userId: string } | { userId: string; clientHash: string; browserSessionId: string | null; exceptId: string }): Promise<number>;
  /** Drops connections not used since `idleSince`, and approvals whose code ran out before `expiredBefore`. */
  sweep(input: { idleSince: string; expiredBefore: string }): Promise<void>;
}
