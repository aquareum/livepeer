import "server-only";

import { and, eq, schema, type Database } from "@livepeer/db";
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse, type AuthenticationResponseJSON, type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON, type RegistrationResponseJSON } from "@simplewebauthn/server";

import { isFresh } from "../auth/fresh";
import type { Session } from "../auth/types";

const { passkeys: rows, passkeyChallenges: challenges } = schema;

/** How long a device has to answer, which is as long as a paused change waits. */
export const CHALLENGE_MINUTES = 5;
/** The most passkeys one person has at an address. */
export const MAX_PASSKEYS = 20;

/** A passkey as its person sees it. */
export interface Passkey {
  id: string;
  /** The browser it was set up in: "Safari on iPhone". */
  name: string;
  created_at: string;
  last_used_at: string | null;
}

type Purpose = typeof challenges.$inferSelect.purpose;
type Who = Pick<Session, "id" | "userId" | "name" | "email" | "authenticatedAt">;
interface Address {
  origin: string;
  rpId: string;
}

/**
 * The passkeys an operator confirms a change with, in place of a trip to the sign-in page
 * (`docs/confirm-in-place.md`). They confirm and never sign in: each call is for a session that already stands,
 * and only that person's own passkeys count.
 */
export interface Passkeys {
  /** Whether the person can confirm with one at this address. */
  has(userId: string, rpId: string): Promise<boolean>;
  /** The person's passkeys at this address, newest first. */
  list(userId: string, rpId: string): Promise<Passkey[]>;
  /** What a new passkey is made with. Null unless the person signed in at the provider within the last five minutes. */
  beginSetup(who: Who, address: Address, instanceName: string): Promise<PublicKeyCredentialCreationOptionsJSON | null>;
  /** Keeps the passkey a device made. Null when its answer doesn't hold. */
  finishSetup(who: Who, address: Address, answer: RegistrationResponseJSON, name: string): Promise<Passkey | null>;
  /** What a device is asked to confirm the change asked for at `asked` with. */
  beginConfirm(who: Who, address: Address, asked: number): Promise<PublicKeyCredentialRequestOptionsJSON | null>;
  /** Whether a device's answer confirms the change it was asked about. Each answer is taken once. */
  confirm(who: Who, address: Address, answer: AuthenticationResponseJSON): Promise<boolean>;
  /** What a device is asked to show that a passkey works with. */
  beginTry(who: Who, address: Address): Promise<PublicKeyCredentialRequestOptionsJSON | null>;
  /** Whether it worked, and which it was. It confirms nothing: not a change, and not that its person was here lately. */
  finishTry(who: Who, address: Address, answer: AuthenticationResponseJSON): Promise<Passkey | null>;
  /** Removes one of the person's passkeys. False when it isn't theirs or doesn't exist. */
  remove(userId: string, id: string): Promise<boolean>;
  /** Removes every one a person has. */
  forget(userId: string): Promise<void>;
}

export interface OnConfirmed {
  /** Notes on the session that its person confirmed it was them. */
  confirmed(sessionId: string): Promise<void>;
  /** Marks the paused change confirmed. False when it isn't the one waiting any more. */
  change(input: { sessionId: string; userId: string; asked: number }): Promise<boolean>;
}

export function passkeysOver(db: Database, on: OnConfirmed, now: () => number = () => Date.now()): Passkeys {
  const of = (userId: string, rpId: string) => db.select().from(rows).where(and(eq(rows.userId, userId), eq(rows.rpId, rpId)));
  const shown = (row: typeof rows.$inferSelect): Passkey => ({ id: row.id, name: row.label, created_at: row.createdAt.toISOString(), last_used_at: row.lastUsedAt?.toISOString() ?? null });
  const named = (row: typeof rows.$inferSelect) => ({ id: row.id, transports: row.transports });

  const ask = async (sessionId: string, purpose: Purpose, challenge: string, asked: number | null) => {
    const values = { challenge, changeAskedAt: asked === null ? null : new Date(asked), expiresAt: new Date(now() + CHALLENGE_MINUTES * 60_000) };
    await db.insert(challenges).values({ sessionId, purpose, ...values }).onConflictDoUpdate({ target: [challenges.sessionId, challenges.purpose], set: values });
  };
  /** Hands over what the session was asked and forgets it, so an answer counts once whether or not it holds. */
  const take = async (sessionId: string, purpose: Purpose) => {
    const [row] = await db.delete(challenges).where(and(eq(challenges.sessionId, sessionId), eq(challenges.purpose, purpose))).returning();
    return row && row.expiresAt.getTime() > now() ? row : null;
  };

  const question = async (who: Who, rpId: string, purpose: "confirm" | "try", asked: number | null) => {
    const had = await of(who.userId, rpId);
    if (had.length === 0) return null;
    const options = await generateAuthenticationOptions({ rpID: rpId, allowCredentials: had.map(named), userVerification: "required" });
    await ask(who.id, purpose, options.challenge, asked);
    return options;
  };
  /** The passkey an answer was made with, when it is the person's own and the answer holds. */
  const answered = async (who: Who, { origin, rpId }: Address, challenge: string, answer: AuthenticationResponseJSON) => {
    if (typeof answer?.id !== "string") return null;
    const [row] = await db.select().from(rows).where(and(eq(rows.id, answer.id), eq(rows.userId, who.userId), eq(rows.rpId, rpId))).limit(1);
    if (!row) return null;
    const checked = await verifyAuthenticationResponse({
      response: answer,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpId,
      credential: { id: row.id, publicKey: new Uint8Array(Buffer.from(row.publicKey, "base64url")), counter: row.counter },
      requireUserVerification: true,
    }).catch(() => null);
    if (!checked?.verified) return null;
    const [used] = await db.update(rows).set({ counter: checked.authenticationInfo.newCounter, lastUsedAt: new Date(now()) }).where(eq(rows.id, row.id)).returning();
    return used ?? null;
  };

  return {
    has: async (userId, rpId) => (await of(userId, rpId).limit(1)).length > 0,

    list: async (userId, rpId) => (await of(userId, rpId)).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).map(shown),

    async beginSetup(who, { rpId }, instanceName) {
      if (!isFresh(who.authenticatedAt, now())) return null;
      const had = await of(who.userId, rpId);
      if (had.length >= MAX_PASSKEYS) return null;
      const options = await generateRegistrationOptions({
        rpName: instanceName,
        rpID: rpId,
        userName: who.email ?? who.name,
        userDisplayName: who.name,
        attestationType: "none",
        excludeCredentials: had.map(named),
        authenticatorSelection: { residentKey: "discouraged", userVerification: "required" },
        preferredAuthenticatorType: "localDevice",
      });
      await ask(who.id, "setup", options.challenge, null);
      return options;
    },

    async finishSetup(who, { origin, rpId }, answer, name) {
      const asked = await take(who.id, "setup");
      // Asked again here: the page may have been left open since the options were handed out.
      if (!asked || !isFresh(who.authenticatedAt, now())) return null;
      const checked = await verifyRegistrationResponse({ response: answer, expectedChallenge: asked.challenge, expectedOrigin: origin, expectedRPID: rpId, requireUserVerification: true }).catch(() => null);
      if (!checked?.verified) return null;
      const { credential } = checked.registrationInfo;
      const [row] = await db
        .insert(rows)
        .values({ id: credential.id, userId: who.userId, rpId, publicKey: Buffer.from(credential.publicKey).toString("base64url"), counter: credential.counter, transports: credential.transports ?? [], label: name, createdAt: new Date(now()), lastUsedAt: null })
        // One that is already someone's stays theirs.
        .onConflictDoNothing()
        .returning();
      return row ? shown(row) : null;
    },

    beginConfirm: (who, { rpId }, asked) => question(who, rpId, "confirm", asked),

    async confirm(who, address, answer) {
      const asked = await take(who.id, "confirm");
      if (!asked?.changeAskedAt || !await answered(who, address, asked.challenge, answer)) return false;
      // The change first: an answer about one that is no longer waiting confirms nothing at all.
      if (!await on.change({ sessionId: who.id, userId: who.userId, asked: asked.changeAskedAt.getTime() })) return false;
      await on.confirmed(who.id);
      return true;
    },

    beginTry: (who, { rpId }) => question(who, rpId, "try", null),

    async finishTry(who, address, answer) {
      const asked = await take(who.id, "try");
      const row = asked ? await answered(who, address, asked.challenge, answer) : null;
      return row ? shown(row) : null;
    },

    remove: async (userId, id) => (await db.delete(rows).where(and(eq(rows.id, id), eq(rows.userId, userId))).returning({ id: rows.id })).length > 0,

    async forget(userId) {
      await db.delete(rows).where(eq(rows.userId, userId));
    },
  };
}
