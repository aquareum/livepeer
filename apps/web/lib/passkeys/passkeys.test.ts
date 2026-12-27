import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";

import { CHANGE_HOURS, mayChange } from "../auth/fresh";
import { postgresBrowserSessionStore } from "../browser-sessions/postgres";
import { browserSessions } from "../browser-sessions/sessions";
import { emptyDatabase, everythingKept, testDatabase, useTestDatabase } from "../data/testing";
import { pausedChangesOver } from "../operator/paused-changes";
import { CHALLENGE_MINUTES, passkeysOver } from "./passkeys";

useTestDatabase();
beforeEach(emptyDatabase);

const SECRET = "a-session-secret-for-the-passkey-tests-001";
const T0 = Date.parse("2026-12-27T15:00:00Z");
const HOUR = 3_600_000;
const HERE = { origin: "https://console.example.test", rpId: "console.example.test" };
const sam = { userId: "usr_demo_sam", name: "Sam Whitfield", email: "sam@example.test", role: "operator" as const };
const priya = { userId: "usr_demo_priya", name: "Priya Raman", email: "priya@example.test", role: "operator" as const };

const b64 = (value: Uint8Array | string) => Buffer.from(value).toString("base64url");
const sha = (value: Uint8Array | string) => createHash("sha256").update(value).digest();
const bytes = (value: Uint8Array) => Buffer.concat([Buffer.from([0x58, value.length]), value]);

/** A device's secure hardware, as far as a browser's answers show it. `checks` is whether it checked who is holding it. */
function device() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" });
  const id = randomBytes(16);
  let count = 0;
  const data = (rpId: string, flags: number, rest = Buffer.alloc(0)) => {
    const counter = Buffer.alloc(4);
    counter.writeUInt32BE((count += 1));
    return Buffer.concat([sha(rpId), Buffer.from([flags]), counter, rest]);
  };
  const said = (type: string, challenge: string, origin: string) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  return {
    id: b64(id),
    setUp(challenge: string, { origin, rpId } = HERE, checks = true): RegistrationResponseJSON {
      const key = Buffer.concat([Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21]), bytes(Buffer.from(jwk.x!, "base64url")), Buffer.from([0x22]), bytes(Buffer.from(jwk.y!, "base64url"))]);
      const auth = data(rpId, checks ? 0x45 : 0x41, Buffer.concat([Buffer.alloc(16), Buffer.from([0, id.length]), id, key]));
      const text = (value: string) => Buffer.concat([Buffer.from([0x60 + value.length]), Buffer.from(value)]);
      const attestationObject = Buffer.concat([Buffer.from([0xa3]), text("fmt"), text("none"), text("attStmt"), Buffer.from([0xa0]), text("authData"), bytes(auth)]);
      return { id: b64(id), rawId: b64(id), type: "public-key", clientExtensionResults: {}, response: { clientDataJSON: b64(said("webauthn.create", challenge, origin)), attestationObject: b64(attestationObject), transports: ["internal"] } };
    },
    confirm(challenge: string, { origin, rpId } = HERE, checks = true): AuthenticationResponseJSON {
      const auth = data(rpId, checks ? 0x05 : 0x01);
      const client = said("webauthn.get", challenge, origin);
      return { id: b64(id), rawId: b64(id), type: "public-key", clientExtensionResults: {}, response: { clientDataJSON: b64(client), authenticatorData: b64(auth), signature: b64(sign("sha256", Buffer.concat([auth, sha(client)]), privateKey)) } };
    },
  };
}

async function open() {
  const clock = { now: T0 };
  const now = () => clock.now;
  const sessions = browserSessions(postgresBrowserSessionStore(testDatabase(), SECRET), SECRET, now);
  const paused = pausedChangesOver(testDatabase(), SECRET, now);
  const passkeys = passkeysOver(testDatabase(), { confirmed: (id) => sessions.confirm(id), change: (input) => paused.confirm(input) }, now);
  const signIn = (identity: typeof sam) => sessions.start({ identity, operatorSource: "claim", authenticatedAt: clock.now / 1000, builderKey: null });
  const press = async (who: { id: string; userId: string }, name = "topUpUser") => {
    await paused.pause({ sessionId: who.id, userId: who.userId, name, args: ["usr_1", 50], page: "/console" });
    return (await paused.peek(who.id))!.asked;
  };
  const { token, session } = await signIn(sam);
  const phone = device();
  const options = await passkeys.beginSetup(session, HERE, "Harbour Films");
  expect(await passkeys.finishSetup(session, HERE, phone.setUp(options!.challenge), "Safari on iPhone")).toMatchObject({ id: phone.id, name: "Safari on iPhone", last_used_at: null });
  return { clock, sessions, paused, passkeys, signIn, press, token, session, phone };
}

describe("confirming with a passkey", () => {
  it("lets a session with an old sign-in make changes again for as long as a sign-in would, and marks the change confirmed", async () => {
    const { clock, sessions, paused, passkeys, press, token, session, phone } = await open();
    clock.now += (CHANGE_HOURS + 1) * HOUR;
    expect(mayChange((await sessions.find(token))!, clock.now)).toBe(false);
    const options = await passkeys.beginConfirm(session, HERE, await press(session));
    expect(options).toMatchObject({ rpId: HERE.rpId, userVerification: "required", allowCredentials: [{ id: phone.id, transports: ["internal"] }] });
    expect(await passkeys.confirm(session, HERE, phone.confirm(options!.challenge))).toBe(true);
    expect(await paused.peek(session.id)).toMatchObject({ state: "confirmed" });
    const after = (await sessions.find(token))!;
    expect(mayChange(after, clock.now)).toBe(true);
    // It is not a sign-in: what asks for one of those still does.
    expect(after.authenticatedAt).toBe(T0 / 1000);
    expect(await passkeys.beginSetup(after, HERE, "Harbour Films")).toBeNull();
    clock.now += CHANGE_HOURS * HOUR + 1000;
    expect(mayChange(after, clock.now)).toBe(false);
    expect((await passkeys.list(sam.userId, HERE.rpId))[0]?.last_used_at).not.toBeNull();
  });

  it("takes an answer once", async () => {
    const { passkeys, press, session, phone } = await open();
    const options = await passkeys.beginConfirm(session, HERE, await press(session));
    const answer = phone.confirm(options!.challenge);
    expect(await passkeys.confirm(session, HERE, answer)).toBe(true);
    await press(session);
    expect(await passkeys.confirm(session, HERE, answer)).toBe(false);
  });

  it("confirms only the change that was on screen", async () => {
    const { clock, sessions, paused, passkeys, press, token, session, phone } = await open();
    const options = await passkeys.beginConfirm(session, HERE, await press(session));
    clock.now += 1000;
    await press(session, "removeOperator");
    expect(await passkeys.confirm(session, HERE, phone.confirm(options!.challenge))).toBe(false);
    expect(await paused.peek(session.id)).toMatchObject({ name: "removeOperator", state: "waiting" });
    expect((await sessions.find(token))!.confirmedAt).toBeNull();
  });

  it("refuses an answer that is late, from elsewhere, or from a device that didn't check who held it", async () => {
    const { clock, passkeys, press, session, phone } = await open();
    const asked = await press(session);
    const challenge = async () => (await passkeys.beginConfirm(session, HERE, asked))!.challenge;
    expect(await passkeys.confirm(session, HERE, phone.confirm(await challenge(), HERE, false))).toBe(false);
    expect(await passkeys.confirm(session, HERE, phone.confirm(await challenge(), { ...HERE, origin: "https://console.example.evil" }))).toBe(false);
    expect(await passkeys.confirm(session, HERE, phone.confirm(b64(randomBytes(32))))).toBe(false);
    const late = await challenge();
    clock.now += CHALLENGE_MINUTES * 60_000;
    expect(await passkeys.confirm(session, HERE, phone.confirm(late))).toBe(false);
  });

  it("counts only the person's own, for their own session", async () => {
    const { passkeys, press, signIn, session, phone } = await open();
    const hers = await signIn(priya);
    expect(await passkeys.has(priya.userId, HERE.rpId)).toBe(false);
    expect(await passkeys.beginConfirm(hers.session, HERE, await press(hers.session))).toBeNull();
    const options = await passkeys.beginSetup(hers.session, HERE, "Harbour Films");
    // Sam's device can't be made Priya's.
    expect(await passkeys.finishSetup(hers.session, HERE, phone.setUp(options!.challenge), "A browser")).toBeNull();
    const own = device();
    const again = await passkeys.beginSetup(hers.session, HERE, "Harbour Films");
    expect(await passkeys.finishSetup(hers.session, HERE, own.setUp(again!.challenge), "A browser")).not.toBeNull();
    const asked = await passkeys.beginConfirm(hers.session, HERE, await press(hers.session));
    expect(await passkeys.confirm(hers.session, HERE, phone.confirm(asked!.challenge))).toBe(false);
    // Nor does an answer to one session count in another.
    const mine = await passkeys.beginConfirm(session, HERE, await press(session));
    expect(await passkeys.confirm(hers.session, HERE, own.confirm(mine!.challenge))).toBe(false);
  });
});

describe("trying a passkey", () => {
  it("shows which one worked, and confirms nothing", async () => {
    const { clock, sessions, paused, passkeys, press, token, session, phone } = await open();
    clock.now += (CHANGE_HOURS + 1) * HOUR;
    await press(session);
    const answer = phone.confirm((await passkeys.beginTry(session, HERE))!.challenge);
    // An answer to one question is no answer to the other.
    expect(await passkeys.confirm(session, HERE, answer)).toBe(false);
    expect(await passkeys.finishTry(session, HERE, answer)).toMatchObject({ id: phone.id, last_used_at: new Date(clock.now).toISOString() });
    expect(await passkeys.finishTry(session, HERE, answer)).toBeNull();
    expect(await paused.peek(session.id)).toMatchObject({ state: "waiting" });
    expect(mayChange((await sessions.find(token))!, clock.now)).toBe(false);
  });

  it("asks nothing of someone with none, and takes nobody else's", async () => {
    const { passkeys, signIn, session, phone } = await open();
    const other = (await signIn(priya)).session;
    expect(await passkeys.beginTry(other, HERE)).toBeNull();
    const { challenge } = (await passkeys.beginTry(session, HERE))!;
    expect(await passkeys.finishTry(other, HERE, phone.confirm(challenge))).toBeNull();
  });
});

describe("a person's passkeys", () => {
  it("are set up only just after a sign-in, by a device that checks who holds it", async () => {
    const { clock, passkeys, session } = await open();
    const options = await passkeys.beginSetup(session, HERE, "Harbour Films");
    expect(options?.excludeCredentials).toHaveLength(1);
    expect(await passkeys.finishSetup(session, HERE, device().setUp(options!.challenge, HERE, false), "A browser")).toBeNull();
    const again = await passkeys.beginSetup(session, HERE, "Harbour Films");
    clock.now += 6 * 60_000;
    expect(await passkeys.finishSetup(session, HERE, device().setUp(again!.challenge), "A browser")).toBeNull();
    expect(await passkeys.beginSetup(session, HERE, "Harbour Films")).toBeNull();
    expect(await passkeys.beginSetup({ ...session, authenticatedAt: null }, HERE, "Harbour Films")).toBeNull();
  });

  it("belong to the address they were made at", async () => {
    const { passkeys } = await open();
    expect(await passkeys.has(sam.userId, HERE.rpId)).toBe(true);
    expect(await passkeys.has(sam.userId, "livepeer.example.test")).toBe(false);
  });

  it("are removed by nobody else, and all go with the account", async () => {
    const { passkeys, phone } = await open();
    expect(await passkeys.remove(priya.userId, phone.id)).toBe(false);
    expect(await passkeys.remove(sam.userId, phone.id)).toBe(true);
    expect(await passkeys.has(sam.userId, HERE.rpId)).toBe(false);
    const { passkeys: more } = await open();
    await more.forget(sam.userId);
    expect(await everythingKept()).not.toContain("Safari on iPhone");
  });
});
