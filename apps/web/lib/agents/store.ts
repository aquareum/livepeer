import "server-only";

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
}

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
  setHeld(userId: string, at: string | null): Promise<void>;
  remove(by: { id: string; userId?: string } | { userId: string } | { userId: string; clientHash: string; exceptId: string }): Promise<number>;
  /** Drops connections not used since `idleSince`, and approvals whose code ran out before `expiredBefore`. */
  sweep(input: { idleSince: string; expiredBefore: string }): Promise<void>;
}
