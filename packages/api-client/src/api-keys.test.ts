import { describe, expect, it } from "vitest";

import { API_KEY_PREFIX, ApiKeyRefused, MAX_ACTIVE_API_KEYS, createApiKeys, keyMayRun, memoryApiKeyStore, sharedAccountId } from "./api-keys";

const T0 = Date.parse("2026-12-04T09:00:00Z");
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function keys() {
  const store = memoryApiKeyStore();
  let clock = T0;
  const service = createApiKeys({ store, hash: (token) => `hash(${[...token].reverse().join("")})`, now: () => clock });
  return { store, service, pass: (ms: number) => void (clock += ms) };
}

describe("API keys people make", () => {
  it("makes a key that is shown once, and keeps its hash and first characters only", async () => {
    const { store, service } = keys();
    const made = await service.create({ userId: "usr_adam", label: "  Render agent  " });
    expect(made.secret).toMatch(/^lpi_[A-Za-z0-9_-]{43}$/);
    expect(made).toMatchObject({ label: "Render agent", prefix: made.secret.slice(0, 8), status: "active", last_used_at: null, revoked_by: null, created_by: null });

    const kept = JSON.stringify(await store.listAll(10));
    expect(kept).not.toContain(made.secret);
    expect(kept).toContain(`hash(${[...made.secret].reverse().join("")})`);
    // Listing never gives the key back.
    expect(JSON.stringify(await service.list("usr_adam"))).not.toContain(made.secret.slice(8));
    // Two keys never come out the same.
    expect((await service.create({ userId: "usr_adam", label: "Other" })).secret).not.toBe(made.secret);
  });

  it("makes a key with limits, counts what it has spent by this month and today, and lets only its person change them", async () => {
    const { service, pass } = keys();
    const made = await service.create({ userId: "usr_adam", label: "CLI", limitCredits: 500 });
    expect(made.spending).toEqual({ limit_credits: 500, daily_limit_credits: null, spent_credits: 0, spent_today_credits: 0 });
    await service.spending.reserve(made.id, "one", 40);
    pass(DAY);
    await service.spending.reserve(made.id, "two", 10);
    expect((await service.change("usr_adam", made.id, { dailyLimitCredits: 100 }))?.spending).toEqual({ limit_credits: 500, daily_limit_credits: 100, spent_credits: 50, spent_today_credits: 10 });
    pass(30 * DAY);
    expect((await service.list("usr_adam"))[0]?.spending).toMatchObject({ spent_credits: 0, spent_today_credits: 0 });
    expect(await service.change("usr_sam", made.id, { limitCredits: null })).toBeNull();
    await expect(service.change("usr_adam", made.id, { limitCredits: 0 })).rejects.toThrow(ApiKeyRefused);
  });

  it("ends a key on its date, says so on the list, and works again once the date is moved", async () => {
    const { service, pass } = keys();
    const made = await service.create({ userId: "usr_adam", label: "CLI", expiresAt: new Date(T0 + DAY).toISOString() });
    expect(made).toMatchObject({ status: "active", expires_at: new Date(T0 + DAY).toISOString() });
    pass(DAY);
    expect(await service.verify(made.secret)).toMatchObject({ status: "expired", last_used_at: null });
    expect((await service.list("usr_adam"))[0]?.status).toBe("expired");
    await expect(service.replace("usr_adam", made.id, true)).rejects.toMatchObject({ code: "ends" });
    // Its other rules can be changed without touching the date that has passed.
    expect(await service.change("usr_adam", made.id, { models: ["veo-3"] })).toMatchObject({ status: "expired", models: ["veo-3"] });
    await expect(service.change("usr_adam", made.id, { expiresAt: new Date(T0).toISOString() })).rejects.toMatchObject({ code: "ends" });
    expect(await service.change("usr_adam", made.id, { expiresAt: null })).toMatchObject({ status: "active", expires_at: null });
    expect(await service.verify(made.secret)).toMatchObject({ status: "active" });
    await expect(service.create({ userId: "usr_adam", label: "CLI", expiresAt: "soon" })).rejects.toMatchObject({ code: "ends" });
  });

  it("holds a key to models by name, whatever size, and never takes an empty list for every model", async () => {
    const { service } = keys();
    const made = await service.create({ userId: "usr_adam", label: "CLI", models: ["seedance--720p5s", "seedance", "flux"] });
    expect(made.models).toEqual(["flux", "seedance"]);
    expect([keyMayRun(made.models, "seedance--1080p10s"), keyMayRun(made.models, "veo-3"), keyMayRun(null, "veo-3")]).toEqual([true, false, true]);
    await expect(service.change("usr_adam", made.id, { models: [] })).rejects.toMatchObject({ code: "models" });
    expect((await service.change("usr_adam", made.id, { models: null }))?.models).toBeNull();
  });

  it("replaces a key in place: the old one stops now, or a day later when it is asked to stay", async () => {
    const { service, pass } = keys();
    const first = await service.create({ userId: "usr_adam", label: "CLI", limitCredits: 500, models: ["flux"] });
    expect(await service.replace("usr_sam", first.id, false)).toBeNull();
    const second = await service.replace("usr_adam", first.id, false);
    expect(second).toMatchObject({ id: first.id, label: "CLI", models: ["flux"], spending: { limit_credits: 500 }, replaced_until: null });
    expect(await service.verify(first.secret)).toBeNull();

    const third = await service.replace("usr_adam", first.id, true);
    expect(third?.replaced_until).toBe(new Date(T0 + DAY).toISOString());
    expect([await service.verify(second!.secret), await service.verify(third!.secret)]).toEqual([expect.objectContaining({ id: first.id }), expect.objectContaining({ id: first.id })]);
    pass(DAY);
    expect(await service.verify(second!.secret)).toBeNull();
    expect((await service.verify(third!.secret))?.replaced_until).toBeNull();
    expect(await service.list("usr_adam")).toHaveLength(1);
  });

  it("stops both of a replaced key when it is revoked, held or replaced again", async () => {
    const { service } = keys();
    const old = await service.create({ userId: "usr_adam", label: "CLI" });
    const next = await service.replace("usr_adam", old.id, true);
    await service.hold("usr_adam");
    expect(await service.verify(old.secret)).toMatchObject({ status: "suspended" });
    await service.release("usr_adam");
    const last = await service.replace("usr_adam", old.id, false);
    expect([await service.verify(old.secret), await service.verify(next!.secret)]).toEqual([null, null]);
    const again = await service.replace("usr_adam", old.id, true);
    await service.revoke("usr_adam", old.id);
    expect([await service.verify(last!.secret), await service.verify(again!.secret)]).toEqual([null, null]);
    expect(await service.replace("usr_adam", old.id, true)).toBeNull();
  });

  it("changes and replaces a shared key, and never someone's own that way", async () => {
    const { service } = keys();
    const own = await service.create({ userId: "usr_adam", label: "CLI" });
    const shared = await service.createShared({ accountId: sharedAccountId(), label: "Site", madeBy: "usr_adam", models: ["flux"] });
    expect(await service.changeShared(shared.id, { models: null, expiresAt: new Date(T0 + DAY).toISOString() })).toMatchObject({ models: null, expires_at: new Date(T0 + DAY).toISOString() });
    const next = await service.replaceShared(shared.id, false);
    expect(next).toMatchObject({ id: shared.id, account_id: shared.account_id });
    expect(await service.verify(shared.secret)).toBeNull();
    expect([await service.changeShared(own.id, { models: ["flux"] }), await service.replaceShared(own.id, false)]).toEqual([null, null]);
  });

  it("finds whose key a token is, and nothing for a wrong one", async () => {
    const { service } = keys();
    const made = await service.create({ userId: "usr_adam", label: "CLI" });
    expect(await service.verify(made.secret)).toMatchObject({ id: made.id, user_id: "usr_adam", status: "active" });
    expect(await service.verify(`${made.secret}x`)).toBeNull();
    expect(await service.verify(`${API_KEY_PREFIX}${"a".repeat(43)}`)).toBeNull();
  });

  it("doesn't read the store for a token that is no key of this instance", async () => {
    const { store, service } = keys();
    let reads = 0;
    const find = store.findByHash;
    store.findByHash = (hash) => {
      reads += 1;
      return find(hash);
    };
    expect(await service.verify("lpk_an_engine_key")).toBeNull();
    expect(await service.verify(`${API_KEY_PREFIX}${"a".repeat(400)}`)).toBeNull();
    expect(reads).toBe(0);
  });

  it("writes when a key was used at most once an hour", async () => {
    const { store, service, pass } = keys();
    const made = await service.create({ userId: "usr_adam", label: "CLI" });
    let writes = 0;
    const touch = store.touch;
    store.touch = (...input) => {
      writes += 1;
      return touch(...input);
    };
    expect((await service.verify(made.secret))?.last_used_at).toBe(new Date(T0).toISOString());
    pass(10 * 60 * 1000);
    await service.verify(made.secret);
    expect(writes).toBe(1);
    pass(HOUR);
    expect((await service.verify(made.secret))?.last_used_at).toBe(new Date(T0 + HOUR + 10 * 60 * 1000).toISOString());
    expect(writes).toBe(2);
  });

  it("stops a revoked key at once, and only its owner's word revokes it", async () => {
    const { service } = keys();
    const made = await service.create({ userId: "usr_adam", label: "CLI" });
    expect(await service.revoke("usr_sam", made.id)).toBeNull();
    expect(await service.verify(made.secret)).not.toBeNull();

    expect(await service.revoke("usr_adam", made.id)).toMatchObject({ id: made.id, status: "revoked", revoked_by: "owner" });
    expect(await service.verify(made.secret)).toBeNull();
    // Asking again changes nothing, and an operator's later word doesn't rewrite who did it.
    expect(await service.revokeAsOperator(made.id)).toMatchObject({ status: "revoked", revoked_by: "owner" });
    expect(await service.revoke("usr_adam", "key_unknown")).toBeNull();
  });

  it("lets an operator revoke anyone's key, and says so on the owner's list", async () => {
    const { service } = keys();
    const made = await service.create({ userId: "usr_adam", label: "CLI" });
    expect(await service.revokeAsOperator(made.id)).toMatchObject({ user_id: "usr_adam", status: "revoked", revoked_by: "operator" });
    expect(await service.verify(made.secret)).toBeNull();
    expect((await service.list("usr_adam"))[0]).toMatchObject({ status: "revoked", revoked_by: "operator" });
    expect(await service.revokeAsOperator("key_unknown")).toBeNull();
  });

  it("holds a suspended person's keys and gives them back when they are resumed", async () => {
    const { service } = keys();
    const mine = await service.create({ userId: "usr_adam", label: "CLI" });
    const gone = await service.create({ userId: "usr_adam", label: "Old" });
    const theirs = await service.create({ userId: "usr_sam", label: "CLI" });
    await service.revoke("usr_adam", gone.id);

    expect(await service.hold("usr_adam")).toBe(1);
    // A held key is found, so the caller can be told why it is refused, and is not marked used.
    expect(await service.verify(mine.secret)).toMatchObject({ status: "suspended", last_used_at: null });
    expect(await service.verify(theirs.secret)).toMatchObject({ status: "active" });
    expect((await service.list("usr_adam")).map((key) => key.status).sort()).toEqual(["revoked", "suspended"]);

    // One made while suspended waits with the rest.
    const later = await service.create({ userId: "usr_adam", label: "New", held: true });
    expect(await service.verify(later.secret)).toMatchObject({ status: "suspended" });

    expect(await service.release("usr_adam")).toBe(2);
    expect(await service.verify(mine.secret)).toMatchObject({ status: "active" });
    expect(await service.verify(later.secret)).toMatchObject({ status: "active" });
    // Resuming never brings back a revoked key.
    expect(await service.verify(gone.secret)).toBeNull();
  });

  it("refuses a key past the limit and one with no name", async () => {
    const { service } = keys();
    for (let index = 0; index < MAX_ACTIVE_API_KEYS; index += 1) await service.create({ userId: "usr_adam", label: `Key ${index}` });
    await expect(service.create({ userId: "usr_adam", label: "One more" })).rejects.toMatchObject({ code: "too_many" });
    // Someone else's count is their own, and a revoked key makes room.
    await service.create({ userId: "usr_sam", label: "CLI" });
    const [first] = await service.list("usr_adam");
    await service.revoke("usr_adam", first!.id);
    await service.create({ userId: "usr_adam", label: "One more" });

    await expect(service.create({ userId: "usr_sam", label: "   " })).rejects.toBeInstanceOf(ApiKeyRefused);
    await expect(service.create({ userId: "usr_sam", label: "x".repeat(61) })).rejects.toMatchObject({ code: "label" });
  });

  it("shows a revoked key on its owner's list for 30 days", async () => {
    const { service, pass } = keys();
    const made = await service.create({ userId: "usr_adam", label: "CLI" });
    await service.revoke("usr_adam", made.id);
    pass(29 * DAY);
    expect(await service.list("usr_adam")).toHaveLength(1);
    pass(2 * DAY);
    expect(await service.list("usr_adam")).toHaveLength(0);
    // The operator's list still has it.
    expect(await service.listAll()).toHaveLength(1);
  });

  it("forgets every key of an account being deleted, and nobody else's", async () => {
    const { service } = keys();
    const mine = await service.create({ userId: "usr_adam", label: "CLI" });
    const theirs = await service.create({ userId: "usr_sam", label: "CLI" });
    expect(await service.forget("usr_adam")).toBe(1);
    expect(await service.verify(mine.secret)).toBeNull();
    expect(await service.list("usr_adam")).toEqual([]);
    expect(await service.verify(theirs.secret)).not.toBeNull();
  });

  it("lists everyone's keys newest first for the operator", async () => {
    const { service, pass } = keys();
    await service.create({ userId: "usr_adam", label: "First" });
    pass(1000);
    await service.create({ userId: "usr_sam", label: "Second" });
    expect((await service.listAll()).map((key) => [key.user_id, key.label])).toEqual([["usr_sam", "Second"], ["usr_adam", "First"]]);
  });
});
