import type { NewPersonInvitation, PersonInvitation, PersonInvitationJoin } from "./types";

/**
 * Invitations that let new people make an ordinary account on an instance that isn't open to everyone
 * (`docs/developer-only-instance.md`, S10). One link admits as many people as the operator said, so a
 * link with a cap of 50 runs a closed beta and a cap of one invites a single customer. Nobody joins the
 * team through one: that is `operator_invitations`.
 *
 * The link's token exists in the clear once, in the answer to `create`. The store holds its hash, and who
 * came in through it by their id only.
 */

export const PERSON_INVITATION_PREFIX = "ivt_";
/** Where a link opens. The page is public; using it is signing in. */
export const INVITE_PATH = "/invite/";
export const MAX_INVITATION_LABEL = 60;
export const MAX_INVITATION_USES = 500;
/** How long a link lasts when the operator doesn't say. */
export const INVITATION_DAYS = 7;
/** The furthest off a link may run out. */
export const MAX_INVITATION_DAYS = 90;
/** A link that was withdrawn or ran out stays on the list for this long, so the operator can see who came through it. */
const ENDED_SHOWN_DAYS = 30;
const LISTED = 200;
const DAY_MS = 86_400_000;

export const invitePath = (token: string) => `${INVITE_PATH}${encodeURIComponent(token)}`;

/** The invitation token in a path such as the `next` a sign-in returns to, or null if it isn't an invitation's. */
export function personInvitationIn(path: string): string | null {
  const [pathname = ""] = path.split(/[?#]/);
  if (!pathname.startsWith(INVITE_PATH)) return null;
  const token = pathname.slice(INVITE_PATH.length);
  return token && !token.includes("/") ? decodeURIComponent(token) : null;
}

export interface PersonInvitationRecord {
  id: string;
  label: string;
  tokenHash: string;
  maxUses: number;
  used: number;
  invitedBy: string | null;
  createdAt: string;
  /** Milliseconds. */
  expiresAt: number;
  revokedAt: string | null;
}

export interface PersonInvitationJoinRecord {
  invitationId: string;
  userId: string;
  joinedAt: string;
}

/** How using a link ended: a place was taken, the person already had theirs, or the link has none to give. */
export type Redeemed = "joined" | "already" | "refused";

export interface PersonInvitationStore {
  insert(record: PersonInvitationRecord): Promise<void>;
  findByHash(tokenHash: string): Promise<PersonInvitationRecord | null>;
  /** Newest first. */
  list(limit: number): Promise<PersonInvitationRecord[]>;
  /** Who came in through these invitations, newest first. */
  joins(invitationIds: string[]): Promise<PersonInvitationJoinRecord[]>;
  /** True if it was not withdrawn before. */
  revoke(id: string, at: string): Promise<boolean>;
  /**
   * Takes a place for a person on a link that is not withdrawn, has not run out and has room, and writes
   * down that they came through it. Decided and written together, so of two people asking for the last
   * place only one is answered `joined`. Someone who already came through this link is answered `already`
   * and takes no second place.
   */
  redeem(id: string, userId: string, at: number): Promise<Redeemed>;
  /** Whether this person came in through any link, withdrawn or not. */
  joined(userId: string): Promise<boolean>;
  /** An account is being deleted: nothing says they came through a link any more. The places they took stay taken. */
  deleteUser(userId: string): Promise<number>;
}

export type PersonInvitationRefusal = "label" | "uses" | "expiry";

export class PersonInvitationRefused extends Error {
  readonly code: PersonInvitationRefusal;
  constructor(code: PersonInvitationRefusal, message: string) {
    super(message);
    this.name = "PersonInvitationRefused";
    this.code = code;
  }
}

/** What the invitation's page may show for a link. Anything but `waiting` says only why it can't be used. */
export type PersonInvitationView = { state: "waiting" } | { state: "full" | "expired" | "revoked" | "unknown" };

export interface NewPersonInvitationInput {
  label: string;
  /** How many people it admits. 1 when left out. */
  maxUses?: number | undefined;
  /** When it runs out, as an ISO time. Seven days from now when left out. */
  expiresAt?: string | undefined;
  /** The operator making it, by id. */
  by: string | null;
}

export interface PersonInvitations {
  create(input: NewPersonInvitationInput): Promise<NewPersonInvitation>;
  /** Every link still in use, and those that ended in the last 30 days, newest first, each with who came through it. */
  list(): Promise<PersonInvitation[]>;
  /** Withdraws a link. People who already came through it keep their accounts. False when there is no such link, or it was withdrawn before. */
  revoke(id: string): Promise<boolean>;
  read(token: string): Promise<PersonInvitationView>;
  /**
   * Whether a link lets this person in. True when they take a place now, or took one through the same link
   * before. Called only for someone with no account yet, so a person who has one is never counted.
   */
  redeem(token: string, userId: string): Promise<boolean>;
  /**
   * Whether this person came in through a link before. They are let in again without it, whatever became of
   * the link since, so being admitted doesn't hang on the payment provider having heard of them yet.
   */
  admittedBefore(userId: string): Promise<boolean>;
  forget(userId: string): Promise<number>;
}

export interface PersonInvitationsOptions {
  store: PersonInvitationStore;
  /** Turns a token into what the store finds it by. The instance passes an HMAC keyed with its own secret. */
  hash: (token: string) => string | Promise<string>;
  now?: () => number;
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function random(bytes: number): string {
  let out = "";
  for (const byte of crypto.getRandomValues(new Uint8Array(bytes))) out += ALPHABET[byte & 63];
  return out;
}

export function createPersonInvitations({ store, hash, now = Date.now }: PersonInvitationsOptions): PersonInvitations {
  const iso = (ms: number) => new Date(ms).toISOString();

  const statusOf = (record: PersonInvitationRecord): PersonInvitation["status"] =>
    record.revokedAt ? "revoked" : record.expiresAt <= now() ? "expired" : record.used >= record.maxUses ? "full" : "waiting";

  const listed = (record: PersonInvitationRecord, joined: PersonInvitationJoin[]): PersonInvitation => ({
    id: record.id,
    label: record.label,
    max_uses: record.maxUses,
    used: record.used,
    status: statusOf(record),
    invited_by: record.invitedBy,
    created_at: record.createdAt,
    expires_at: iso(record.expiresAt),
    joined,
  });

  const find = async (token: string) => (token.startsWith(PERSON_INVITATION_PREFIX) && token.length <= 200 ? store.findByHash(await hash(token)) : null);

  return {
    async create({ label, maxUses = 1, expiresAt, by }) {
      const name = label.trim();
      if (name === "" || name.length > MAX_INVITATION_LABEL) throw new PersonInvitationRefused("label", `Give the invitation a name of up to ${MAX_INVITATION_LABEL} characters.`);
      if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > MAX_INVITATION_USES) throw new PersonInvitationRefused("uses", `An invitation admits between 1 and ${MAX_INVITATION_USES} people.`);
      const at = now();
      const expires = expiresAt === undefined ? at + INVITATION_DAYS * DAY_MS : Date.parse(expiresAt);
      if (!Number.isFinite(expires) || expires <= at || expires > at + MAX_INVITATION_DAYS * DAY_MS) {
        throw new PersonInvitationRefused("expiry", `Choose a day in the next ${MAX_INVITATION_DAYS} for the invitation to run out.`);
      }
      // 43 characters of 6 bits each: 258 bits.
      const token = `${PERSON_INVITATION_PREFIX}${random(43)}`;
      const record: PersonInvitationRecord = { id: `pinv_${random(16)}`, label: name, tokenHash: await hash(token), maxUses, used: 0, invitedBy: by, createdAt: iso(at), expiresAt: expires, revokedAt: null };
      await store.insert(record);
      return { ...listed(record, []), path: invitePath(token) };
    },

    async list() {
      const since = now() - ENDED_SHOWN_DAYS * DAY_MS;
      const shown = (await store.list(LISTED)).filter((record) => (record.revokedAt ? Date.parse(record.revokedAt) > since : record.expiresAt > since));
      const joins = await store.joins(shown.map((record) => record.id));
      return shown.map((record) => listed(record, joins.filter((join) => join.invitationId === record.id).map((join) => ({ user_id: join.userId, joined_at: join.joinedAt }))));
    },

    revoke: (id) => store.revoke(id, iso(now())),

    async read(token) {
      const record = await find(token);
      if (!record) return { state: "unknown" };
      return { state: statusOf(record) };
    },

    async redeem(token, userId) {
      const record = await find(token);
      if (!record) return false;
      return (await store.redeem(record.id, userId, now())) !== "refused";
    },

    admittedBefore: (userId) => store.joined(userId),

    forget: (userId) => store.deleteUser(userId),
  };
}

/** Keeps invitations in memory: tests, and nothing else. An instance keeps them in its database. */
export function memoryPersonInvitationStore(): PersonInvitationStore {
  const rows = new Map<string, PersonInvitationRecord>();
  let joins: PersonInvitationJoinRecord[] = [];
  return {
    async insert(record) {
      rows.set(record.id, { ...record });
    },
    async findByHash(tokenHash) {
      const found = [...rows.values()].find((row) => row.tokenHash === tokenHash);
      return found ? { ...found } : null;
    },
    async list(limit) {
      return [...rows.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)).slice(0, limit).map((row) => ({ ...row }));
    },
    async joins(invitationIds) {
      return joins.filter((join) => invitationIds.includes(join.invitationId)).sort((a, b) => b.joinedAt.localeCompare(a.joinedAt) || a.userId.localeCompare(b.userId)).map((join) => ({ ...join }));
    },
    async revoke(id, at) {
      const row = rows.get(id);
      if (!row || row.revokedAt) return false;
      row.revokedAt = at;
      return true;
    },
    async redeem(id, userId, at) {
      const row = rows.get(id);
      if (!row) return "refused";
      if (joins.some((join) => join.invitationId === id && join.userId === userId)) return "already";
      if (row.revokedAt || row.expiresAt <= at || row.used >= row.maxUses) return "refused";
      row.used += 1;
      joins.push({ invitationId: id, userId, joinedAt: new Date(at).toISOString() });
      return "joined";
    },
    async joined(userId) {
      return joins.some((join) => join.userId === userId);
    },
    async deleteUser(userId) {
      const before = joins.length;
      joins = joins.filter((join) => join.userId !== userId);
      return before - joins.length;
    },
  };
}
