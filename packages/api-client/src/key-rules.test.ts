import { describe, expect, it } from "vitest";

import { createApiKeys, memoryApiKeyStore, sharedAccountId } from "./api-keys";
import { memoryKeyRulesStore, readKeyRules, type KeyRules } from "./key-rules";

const T0 = Date.parse("2026-12-31T09:00:00Z");
const DAY = 86_400_000;
const at = (days: number) => new Date(T0 + days * DAY).toISOString();
const OPEN: KeyRules = { maxDays: null, limitCredits: null, models: null };

function instance() {
  let clock = T0;
  const service = createApiKeys({ store: memoryApiKeyStore(), rules: memoryKeyRulesStore(), hash: (token) => token, now: () => clock });
  const make = (extra: Partial<Parameters<typeof service.create>[0]> = {}) => service.create({ userId: "usr_adam", label: "CLI", ...extra });
  return { service, make, day: (days: number) => void (clock = T0 + days * DAY) };
}

describe("what everyone's own keys are held to", () => {
  it("holds a key that was there before, and gives back what its person chose once it goes", async () => {
    const { service, make } = instance();
    const key = await make({ limitCredits: 900, models: ["flux", "veo-3"] });
    await service.setRules({ maxDays: 30, limitCredits: 500, models: ["veo-3", "kling"] });
    const held = { expires_at: at(30), ends_by: at(30), models: ["veo-3"], spending: { limit_credits: 500 } };
    expect(await service.verify(key.secret)).toMatchObject(held);
    expect((await service.list("usr_adam"))[0]).toMatchObject(held);
    expect((await service.listAll())[0]).toMatchObject(held);
    await service.setRules(OPEN);
    expect(await service.verify(key.secret)).toMatchObject({ expires_at: null, ends_by: null, models: ["flux", "veo-3"], spending: { limit_credits: 900 } });
  });

  it("leaves a stricter key as it is", async () => {
    const { service, make } = instance();
    await service.setRules({ maxDays: 30, limitCredits: 500, models: ["veo-3", "kling"] });
    expect(await make({ limitCredits: 100, expiresAt: at(7), models: ["kling"] })).toMatchObject({ expires_at: at(7), models: ["kling"], spending: { limit_credits: 100 } });
  });

  it("refuses to make or change a key to more", async () => {
    const { service, make } = instance();
    await service.setRules({ maxDays: 30, limitCredits: 500, models: ["veo-3"] });
    const { id } = await make();
    for (const [change, code] of [[{ limitCredits: 501 }, "limit"], [{ expiresAt: at(40) }, "ends"], [{ models: ["veo-3", "flux"] }, "models"]] as const) {
      const asked = change as Parameters<typeof service.change>[2];
      await expect(make(asked)).rejects.toMatchObject({ code });
      await expect(service.change("usr_adam", id, asked)).rejects.toMatchObject({ code });
    }
    // Taking its own away leaves the rule.
    expect(await service.change("usr_adam", id, { limitCredits: null, expiresAt: null, models: null })).toMatchObject({ expires_at: at(30), models: ["veo-3"], spending: { limit_credits: 500 } });
  });

  it("runs nothing when a key and the rules have no model in common", async () => {
    const { service, make } = instance();
    const key = await make({ models: ["flux"] });
    await service.setRules({ ...OPEN, models: ["veo-3"] });
    expect((await service.verify(key.secret))?.models).toEqual([]);
  });

  it("counts a key's days from when it was made, from the rule for an older one, and again once it is replaced", async () => {
    const { service, make, day } = instance();
    const old = await make();
    day(100);
    await service.setRules({ ...OPEN, maxDays: 30 });
    expect((await service.verify(old.secret))?.expires_at).toBe(at(130));
    // Saving the other rules doesn't start anyone's days again.
    day(110);
    await service.setRules({ ...OPEN, maxDays: 30, limitCredits: 500 });
    expect((await make()).expires_at).toBe(at(140));
    expect((await service.verify(old.secret))?.expires_at).toBe(at(130));

    day(129.5);
    const next = await service.replace("usr_adam", old.id, true);
    // The one it replaces has no longer than it had.
    expect(next).toMatchObject({ expires_at: at(159.5), replaced_until: at(130) });
    day(130);
    expect(await service.verify(old.secret)).toBeNull();
    day(160);
    expect((await service.verify(next?.secret ?? ""))?.status).toBe("expired");
    const again = await service.replace("usr_adam", old.id, true);
    expect(again).toMatchObject({ status: "active", replaced_until: null });
    expect(await service.verify(next?.secret ?? "")).toBeNull();
  });

  it("counts against the lower month's limit", async () => {
    const { service, make } = instance();
    const { id } = await make();
    await service.setRules({ ...OPEN, limitCredits: 50 });
    expect(await service.spending.reserve(id, "one", 40)).toMatchObject({ room: true });
    expect(await service.spending.reserve(id, "two", 20)).toEqual({ room: false, period: "month", limit: 50, left: 10 });
  });

  it("doesn't hold a shared key", async () => {
    const { service } = instance();
    await service.setRules({ maxDays: 1, limitCredits: 1, models: ["veo-3"] });
    const shared = await service.createShared({ accountId: sharedAccountId(), label: "App", madeBy: "usr_adam", models: ["flux"] });
    expect(await service.verify(shared.secret)).toMatchObject({ expires_at: null, ends_by: null, models: ["flux"], spending: null });
  });

  it("refuses rules that aren't any, and never reads something else as having none", async () => {
    const { service } = instance();
    for (const rules of [{ ...OPEN, maxDays: 0 }, { ...OPEN, maxDays: 1.5 }, { ...OPEN, limitCredits: -1 }, { ...OPEN, models: [] }]) await expect(service.setRules(rules)).rejects.toThrow();
    expect(await service.rules()).toEqual(OPEN);
    expect(readKeyRules({ ...OPEN, daysSince: null })).toEqual({ ...OPEN, daysSince: null });
    for (const saved of [null, {}, { ...OPEN, daysSince: null, limitCredits: "50" }]) expect(readKeyRules(saved)).toBeNull();
  });
});
