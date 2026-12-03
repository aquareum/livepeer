import { describe, expect, it } from "vitest";
import { createPreferences, memoryPreferenceStore, preferencesFrom, preferencesPatch, type PreferenceStore } from "./preferences";

import { NotAllowed, createApiClient, createApiKeys, createCharacters, createMockProvider, memoryApiKeyStore, memoryCharacterStore, type PurchaseResult } from "./index";

const RETURN = { success: "https://app.example/settings/plan?checkout=success", cancel: "https://app.example/settings/plan?checkout=cancelled" };
/** The balance a purchase that completed at once came to. */
const credited = (result: PurchaseResult): number => {
  if (result.status !== "completed") throw new Error(`expected a completed purchase, got ${result.status}`);
  return result.balance.credits;
};

const client = () => createApiClient({ env: { MOCK_ONLY: "1" }, provider: createMockProvider(), user: { id: "usr_demo_adam", name: "Adam Soffer" } });

describe("credits and plans", () => {
  it("the balance is the allocation balance", async () => {
    const { data } = await client().getCreditBalance();
    expect(data.credits).toBe(2480);
    expect(data.allowance.available).toBe("24.80");
  });

  it("buying a pack tops up the allocation by exactly the pack", async () => {
    const api = client();
    const { data } = await api.buyCreditPack("pck_usd25", crypto.randomUUID(), RETURN);
    expect(credited(data)).toBe(2480 + 2500);
    await expect(api.buyCreditPack("pck_nope", crypto.randomUUID(), RETURN)).rejects.toThrow();
  });

  it("a pack no longer offered isn't shown or sold", async () => {
    const provider = createMockProvider();
    const api = createApiClient({ env: { MOCK_ONLY: "1" }, provider, user: { id: "usr_demo_adam", name: "Adam Soffer" } });
    await provider.plans.updateCreditPack("pck_usd50", { active: false });
    expect((await api.getAccount()).data.packs.map((pack) => pack.id)).not.toContain("pck_usd50");
    await expect(api.buyCreditPack("pck_usd50", crypto.randomUUID(), RETURN)).rejects.toThrow();
  });

  it("tops up an amount the user chooses, within the operator's limits", async () => {
    const provider = createMockProvider();
    const api = createApiClient({ env: { MOCK_ONLY: "1" }, provider, user: { id: "usr_demo_adam", name: "Adam Soffer" } });
    expect((await api.getAccount()).data.top_up).toMatchObject({ min: { amount: "5.00" }, max: { amount: "500.00" }, credits_per_usd: 100 });
    expect(credited((await api.buyCredits({ amount: "37.00", currency: "USD" }, crypto.randomUUID(), RETURN)).data)).toBe(2480 + 3700);
    await expect(api.buyCredits({ amount: "2.00", currency: "USD" }, crypto.randomUUID(), RETURN)).rejects.toThrow();
    await expect(api.buyCredits({ amount: "900.00", currency: "USD" }, crypto.randomUUID(), RETURN)).rejects.toThrow();
    await provider.plans.updateTopUpRange({ enabled: false });
    expect((await api.getAccount()).data.top_up).toBeNull();
    await expect(api.buyCredits({ amount: "37.00", currency: "USD" }, crypto.randomUUID(), RETURN)).rejects.toThrow();
  });

  it("keeps the person's cards: added on the provider's page, made the default, removed", async () => {
    const api = client();
    expect((await api.listPaymentMethods()).data).toEqual([]);
    expect((await api.addPaymentMethod(RETURN)).data).toEqual({ url: RETURN.success });
    await api.addPaymentMethod(RETURN);
    const [first, second] = (await api.listPaymentMethods()).data;
    expect([first?.is_default, second?.is_default]).toEqual([true, false]);
    expect((await api.setDefaultPaymentMethod(second!.id)).data.map((card) => card.is_default)).toEqual([false, true]);
    const left = (await api.removePaymentMethod(second!.id)).data;
    expect(left.map((card) => [card.id, card.is_default])).toEqual([[first!.id, true]]);
  });

  it("changes and cancels a plan", async () => {
    const api = client();
    expect((await api.getAccount()).data.plan).toBeNull();
    expect((await api.changePlan("pln_studio")).data?.name).toBe("Studio");
    expect((await api.getAccount()).data.plan?.id).toBe("pln_studio");
    expect((await api.changePlan(null)).data).toBeNull();
  });

  it("a user without an allocation has no credits", async () => {
    const api = createApiClient({ env: { MOCK_ONLY: "1" }, provider: createMockProvider(), user: { id: "usr_new", name: "New" } });
    expect((await api.getCreditBalance()).data.credits).toBe(0);
  });
});

describe("library", () => {
  it("searches by what is in the media, not only its title", async () => {
    const { data } = await client().listMedia({ query: "neon" });
    expect(data.map((item) => item.title)).toEqual(["Night run, tracking shot"]);
  });

  it("filters by kind and deletes", async () => {
    const api = client();
    const audio = (await api.listMedia({ kind: "audio" })).data;
    expect(audio.every((item) => item.kind === "audio")).toBe(true);
    expect((await api.deleteMedia(audio[0]!.id)).data).toBe(true);
    expect((await api.listMedia({ kind: "audio" })).data).toHaveLength(audio.length - 1);
  });
});

describe("characters", () => {
  it("hides mature characters unless asked", async () => {
    const api = client();
    const safe = (await api.listCharacters({ scope: "public" })).data;
    const all = (await api.listCharacters({ scope: "public", includeMature: true })).data;
    expect(safe.some((entry) => entry.mature)).toBe(false);
    expect(all.length).toBeGreaterThan(safe.length);
  });

  it("creates a private character owned by the user", async () => {
    const api = client();
    const created = (await api.createCharacter({ name: "Test Pilot", tagline: "Flies", description: "A pilot.", greeting: "Ready?", visibility: "private", mature: false })).data;
    expect(created).toMatchObject({ slug: "test-pilot", mine: true, author: "Adam Soffer" });
    expect((await api.listCharacters({ scope: "mine" })).data.map((entry) => entry.slug)).toContain("test-pilot");
    expect((await api.listCharacters({ scope: "public" })).data.map((entry) => entry.slug)).not.toContain("test-pilot");
  });

  it("changes and deletes a character made here, and never one of the sample cast", async () => {
    const api = client();
    const made = (await api.createCharacter({ name: "Quay Hand", tagline: "", description: "Works the docks.", greeting: "Mind the rope.", look: "A broad man in a wax jacket.", visibility: "private", mature: false })).data;
    expect(made.look).toBe("A broad man in a wax jacket.");
    expect((await api.updateCharacter(made.slug, { name: "Quay Master", look: "A broad man in a blue cap." })).data).toMatchObject({ slug: made.slug, name: "Quay Master", look: "A broad man in a blue cap.", greeting: "Mind the rope." });
    expect((await api.updateCharacter("mara-the-director", { name: "Mine" })).data).toBeNull();
    expect((await api.deleteCharacter("mara-the-director")).data).toBe(false);
    expect((await api.deleteCharacter(made.slug)).data).toBe(true);
    expect((await api.getCharacter(made.slug)).data).toBeNull();
    // The sample cast says how each of them looks.
    expect((await api.getCharacter("mara-the-director")).data?.look).toMatch(/silver hair/);
  });
});

describe("characters an instance keeps", () => {
  const adam = { id: "usr_real_adam", name: "Adam Soffer" };
  const wren = { name: "Wren", tagline: "", description: "Rides the last tram.", greeting: "Where to?", look: "A wiry woman in a yellow rain cape.", visibility: "public" as const, mature: false };

  it("reads and writes the instance's own records, with no sample cast and nobody's name", async () => {
    const characters = createCharacters({ store: memoryCharacterStore() });
    const api = createApiClient({ env: {}, provider: createMockProvider(), user: adam, characters });
    expect(await api.listCharacters()).toEqual({ data: [], source: "live" });
    const made = await api.createCharacter(wren);
    expect(made).toMatchObject({ source: "live", data: { mine: true, author: "", look: wren.look } });
    expect(JSON.stringify(made.data)).not.toContain("Adam");
    expect((await api.updateCharacter(made.data.slug, { name: "Wren the Courier" })).data?.name).toBe("Wren the Courier");

    const guest = createApiClient({ env: {}, provider: createMockProvider(), characters });
    expect((await guest.getCharacter(made.data.slug)).data).toMatchObject({ name: "Wren the Courier", mine: false });
    await expect(guest.createCharacter(wren)).rejects.toBeInstanceOf(NotAllowed);
    await expect(guest.deleteCharacter(made.data.slug)).rejects.toBeInstanceOf(NotAllowed);

    expect((await api.deleteCharacter(made.data.slug)).data).toBe(true);
    expect((await guest.getCharacter(made.data.slug)).data).toBeNull();
  });

  it("holds a character made by someone who is suspended", async () => {
    const characters = createCharacters({ store: memoryCharacterStore() });
    const api = createApiClient({ env: {}, provider: createMockProvider(), user: adam, characters, charactersHeld: async () => true });
    const made = (await api.createCharacter(wren)).data;
    expect(await characters.get("usr_real_rae", made.slug)).toBeNull();
    expect((await api.getCharacter(made.slug)).data?.slug).toBe(made.slug);
  });

  it("deletes a person's characters with their account", async () => {
    const characters = createCharacters({ store: memoryCharacterStore() });
    const api = createApiClient({ env: {}, provider: createMockProvider(), user: adam, characters });
    const made = (await api.createCharacter(wren)).data;
    await api.deleteAccount();
    expect(await characters.get(null, made.slug)).toBeNull();
  });

  it("is the sample cast in mock-only mode, and puts nothing in the instance's store", async () => {
    const store = memoryCharacterStore();
    const api = createApiClient({ env: { MOCK_ONLY: "1" }, provider: createMockProvider(), user: adam, characters: createCharacters({ store }) });
    const made = await api.createCharacter({ ...wren, name: "Mock Only Wren" });
    expect(made.source).toBe("mock");
    expect((await api.listCharacters({ scope: "public" })).data.map((entry) => entry.slug)).toContain("mara-the-director");
    expect(await store.countForOwner(adam.id)).toBe(0);
  });
});

describe("keys and preferences", () => {
  it("shows a new key's secret once and only a prefix afterwards", async () => {
    const api = client();
    const created = (await api.createApiKey("CI")).data;
    expect(created.secret.startsWith("lpi_")).toBe(true);
    const listed = (await api.listApiKeys()).data.find((key) => key.id === created.id);
    expect(listed).toBeDefined();
    expect(listed).not.toHaveProperty("secret");
    expect((await api.verifyApiKey(created.secret)).data?.id).toBe(created.id);
    expect((await api.verifyApiKey("lpi_not_a_key")).data).toBeNull();
    expect((await api.revokeApiKey(created.id)).data?.status).toBe("revoked");
    expect((await api.verifyApiKey(created.secret)).data).toBeNull();
  });

  it("adult content is off by default and needs a confirmed age", async () => {
    const api = client();
    expect((await api.getPreferences()).data).toMatchObject({ ageConfirmed: false, adultContent: false });
    await expect(api.updatePreferences({ adultContent: true })).rejects.toMatchObject({ name: "PreferenceRefused", field: "adultContent" });
    expect((await api.updatePreferences({ ageConfirmed: true, adultContent: true })).data.adultContent).toBe(true);
    expect((await api.updatePreferences({ ageConfirmed: false })).data.adultContent).toBe(false);
  });

  it("reads a change to preferences, and refuses a setting there isn't or a value one can't take", () => {
    expect(preferencesPatch({ enterSends: false, defaultAspect: "1:1", defaultDuration: 15, adultContent: undefined })).toEqual({ enterSends: false, defaultAspect: "1:1", defaultDuration: 15 });
    expect(preferencesPatch({})).toEqual({});
    for (const [input, field] of [[{ saveChats: true }, "saveChats"], [{ confirmBeforeSpending: 1 }, "confirmBeforeSpending"], [{ defaultAspect: "4:3" }, "defaultAspect"], [{ defaultDuration: "5" }, "defaultDuration"], [{ defaultDuration: 7 }, "defaultDuration"]] as const) {
      expect(() => preferencesPatch(input)).toThrow(expect.objectContaining({ name: "PreferenceRefused", field }));
    }
  });
});

describe("preferences on an instance that keeps them", () => {
  const adam = { id: "usr_kc_adam", name: "Adam Soffer" };
  const ines = { id: "usr_kc_ines", name: "Inés Castellanos" };
  const DEFAULTS = { ageConfirmed: false, adultContent: false, confirmBeforeSpending: true, enterSends: true, defaultAspect: "16:9", defaultDuration: 5, memory: true, makeMemories: true };

  it("reads and changes a person's settings in the instance's store, and another client finds them", async () => {
    const preferences = createPreferences({ store: memoryPreferenceStore() });
    const api = createApiClient({ env: {}, provider: createMockProvider(), user: adam, preferences });
    expect(await api.getPreferences()).toEqual({ data: DEFAULTS, source: "live" });
    expect(await api.updatePreferences({ defaultAspect: "9:16", confirmBeforeSpending: false })).toEqual({ data: { ...DEFAULTS, defaultAspect: "9:16", confirmBeforeSpending: false }, source: "live" });
    // Another device, or the same person after signing out and in, is another client over the same store.
    const elsewhere = createApiClient({ env: {}, provider: createMockProvider(), user: adam, preferences });
    expect((await elsewhere.getPreferences()).data).toMatchObject({ defaultAspect: "9:16", confirmBeforeSpending: false });
    // Nobody else's are touched.
    expect((await createApiClient({ env: {}, provider: createMockProvider(), user: ines, preferences }).getPreferences()).data).toEqual(DEFAULTS);
  });

  it("forgets them when the account is deleted", async () => {
    const store = memoryPreferenceStore();
    const preferences = createPreferences({ store });
    const api = createApiClient({ env: {}, provider: createMockProvider(), user: adam, preferences });
    await api.updatePreferences({ ageConfirmed: true, adultContent: true });
    expect(await store.read(adam.id)).toMatchObject({ adultContent: true, ageConfirmedAt: expect.any(String) });
    await api.deleteAccount();
    expect(await store.read(adam.id)).toBeNull();
  });

  it("never touches the store in mock-only mode", async () => {
    const untouched: PreferenceStore = { read: () => Promise.reject(new Error("read")), merge: () => Promise.reject(new Error("merge")), forget: () => Promise.reject(new Error("forget")) };
    const api = createApiClient({ env: { MOCK_ONLY: "1" }, provider: createMockProvider(), user: { id: "usr_mock_only", name: "Adam Soffer" }, preferences: createPreferences({ store: untouched }) });
    expect((await api.updatePreferences({ enterSends: false })).source).toBe("mock");
    expect(await api.getPreferences()).toEqual({ data: { ...DEFAULTS, enterSends: false }, source: "mock" });
  });

  it("reads a document from another release without breaking: unknown settings and values no longer allowed fall back", () => {
    expect(preferencesFrom({ saveChats: false, defaultAspect: "4:3", defaultDuration: 30, enterSends: "no", confirmBeforeSpending: false })).toEqual({ ...DEFAULTS, confirmBeforeSpending: false });
    // Adult content counts only with a confirmed age, whatever the document says.
    expect(preferencesFrom({ adultContent: true })).toMatchObject({ ageConfirmed: false, adultContent: false });
    expect(preferencesFrom({ adultContent: true, ageConfirmedAt: null })).toMatchObject({ adultContent: false });
    expect(preferencesFrom({ adultContent: true, ageConfirmedAt: "2026-12-05T14:00:00.000Z" })).toMatchObject({ ageConfirmed: true, adultContent: true });
  });
});

describe("keys on an instance that keeps them", () => {
  const adam = { id: "usr_kc_adam", name: "Adam Soffer" };
  const kept = () => createApiKeys({ store: memoryApiKeyStore(), hash: (token) => `hashed:${token.length}:${[...token].reverse().join("")}` });

  it("makes, lists, checks and revokes a person's keys in the instance's store", async () => {
    const apiKeys = kept();
    const api = createApiClient({ env: {}, provider: createMockProvider(), user: adam, apiKeys });
    expect(await api.listApiKeys()).toEqual({ data: [], source: "live" });

    const created = await api.createApiKey("CI");
    expect(created.source).toBe("live");
    expect(created.data.secret).toMatch(/^lpi_/);
    expect((await api.listApiKeys()).data).toMatchObject([{ id: created.data.id, label: "CI", status: "active" }]);
    expect((await api.listApiKeys()).data[0]).not.toHaveProperty("secret");

    // Whoever asks, a key is its maker's: the caller checking it needn't be anyone.
    const nobody = createApiClient({ env: {}, provider: createMockProvider(), apiKeys });
    expect(await nobody.verifyApiKey(created.data.secret)).toMatchObject({ source: "live", data: { id: created.data.id, user_id: adam.id, workspace_id: null, status: "active" } });
    expect((await nobody.verifyApiKey("lpi_not_a_key")).data).toBeNull();

    // Someone else neither sees it nor revokes it.
    const sam = createApiClient({ env: {}, provider: createMockProvider(), user: { id: "usr_kc_sam", name: "Sam" }, apiKeys });
    expect((await sam.listApiKeys()).data).toEqual([]);
    expect((await sam.revokeApiKey(created.data.id)).data).toBeNull();

    expect((await api.revokeApiKey(created.data.id)).data).toMatchObject({ status: "revoked", revoked_by: "owner" });
    expect((await nobody.verifyApiKey(created.data.secret)).data).toBeNull();
  });

  it("answers with the same shape as the mock does", async () => {
    const live = (await createApiClient({ env: {}, provider: createMockProvider(), user: adam, apiKeys: kept() }).createApiKey("CI")).data;
    const mocked = (await client().createApiKey("CI")).data;
    expect(Object.keys(live).sort()).toEqual(Object.keys(mocked).sort());
  });

  it("stays the mock's in mock-only mode, whatever store it is given", async () => {
    const apiKeys = kept();
    const api = createApiClient({ env: { MOCK_ONLY: "1" }, provider: createMockProvider(), user: adam, apiKeys });
    expect((await api.createApiKey("CI")).source).toBe("mock");
    expect((await api.listApiKeys()).source).toBe("mock");
    expect(await apiKeys.listAll()).toEqual([]);
  });

  it("makes a key for a suspended person that waits with their others", async () => {
    const api = createApiClient({ env: {}, provider: createMockProvider(), user: adam, apiKeys: kept(), apiKeysHeld: async () => true });
    const created = (await api.createApiKey("CI")).data;
    expect(created.status).toBe("suspended");
    expect((await api.verifyApiKey(created.secret)).data).toMatchObject({ status: "suspended" });
  });

  it("makes no key for nobody, and none in a workspace yet", async () => {
    const apiKeys = kept();
    await expect(createApiClient({ env: {}, provider: createMockProvider(), apiKeys }).createApiKey("CI")).rejects.toBeInstanceOf(NotAllowed);
    const inWorkspace = createApiClient({ env: {}, provider: createMockProvider(), user: { id: "usr_demo_adam", name: "Adam Soffer" }, workspaceId: "wsp_northlight", apiKeys });
    await expect(inWorkspace.createApiKey("CI")).rejects.toThrow(/workspace/);
    expect((await inWorkspace.listApiKeys()).data).toEqual([]);
    expect(await apiKeys.listAll()).toEqual([]);
  });
});
