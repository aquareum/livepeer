import "server-only";

/** A browser's session as the instance keeps it. The token itself is never stored, only a keyed hash. */
export interface BrowserRecord {
  id: string;
  tokenHash: string;
  userId: string;
  /** What the browser calls itself, as "Chrome on macOS". Not the person's name. */
  label: string;
  name: string;
  email: string | null;
  role: "user" | "operator";
  /** On whose word they are an operator: the identity provider's (`claim`) or this instance's team list (`grant`). Null for a user. */
  operatorSource: "claim" | "grant" | null;
  /** The person's builder key, sealed with SESSION_SECRET. It never travels in the cookie. */
  builderKey: string | null;
  /** The workspace the person is working in, or null for their personal account. Only a pointer. */
  workspaceId: string | null;
  /** When the provider says they actually signed in. Null when it didn't say. */
  authenticatedAt: string | null;
  /** When they last confirmed it was them, with a passkey or for Studio. Null when they never have. */
  confirmedAt: string | null;
  createdAt: string;
  lastUsedAt: string;
}

/** What can change about a session while it lasts: the person's standing and the account they work in. */
export type BrowserChange = Pick<BrowserRecord, "role" | "operatorSource" | "workspaceId">;

/**
 * Where browser sessions live. Ending one from the server needs state, which a sealed cookie doesn't have.
 * One method per thing the sessions need of it, so a database answers each with one statement.
 */
export interface BrowserSessionStore {
  create(record: BrowserRecord): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<BrowserRecord | null>;
  find(id: string): Promise<BrowserRecord | null>;
  /** Notes when a session was last used. */
  touch(id: string, at: string): Promise<void>;
  /** Notes that its person confirmed it was them. */
  confirm(id: string, at: string): Promise<void>;
  /** False when there is no such session. */
  change(id: string, change: BrowserChange): Promise<boolean>;
  listForUser(userId: string): Promise<BrowserRecord[]>;
  /**
   * Ends one session, one of a person's sessions, or every one a person has, with or without the one named.
   * Answers with how many ended.
   */
  remove(by: { id: string; userId?: string } | { userId: string; exceptId?: string | null }): Promise<number>;
  /** Drops sessions not used since `idleSince`, and those on the provider's word that began before `vouchedBefore`. */
  sweep(input: { idleSince: string; vouchedBefore: string }): Promise<void>;
}
