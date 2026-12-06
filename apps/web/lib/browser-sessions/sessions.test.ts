import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { emptyDatabase, everythingKept, rowsOf, testDatabase, useTestDatabase } = await import("../data/testing");
const { postgresBrowserSessionStore } = await import("./postgres");
const { browserLabel, browserSessions, BROWSER_TOKEN_PREFIX, IDLE_DAYS, VOUCHED_DAYS } = await import("./sessions");

useTestDatabase();
beforeEach(emptyDatabase);

const secret = "s".repeat(32);
const DAY = 86_400_000;
const T0 = Date.parse("2026-12-06T09:00:00Z");
const adam = { userId: "usr_demo_adam", name: "Adam Soffer", email: "adam@example.test", role: "user" as const };
const sam = { userId: "usr_demo_sam", name: "Sam Whitfield", email: "sam@example.test", role: "operator" as const };

/** Sessions over the test's database, with a clock the test moves. */
function open() {
  const clock = { now: T0 };
  return { clock, sessions: browserSessions(postgresBrowserSessionStore(testDatabase(), secret), secret, () => clock.now) };
}

describe("browser sessions", () => {
  it("opens for the token it handed out, and for nothing else", async () => {
    const { sessions } = open();
    const { token, session } = await sessions.start({ identity: adam, authenticatedAt: T0 / 1000, builderKey: "lpk_adams_own_key" });
    expect(token.startsWith(BROWSER_TOKEN_PREFIX)).toBe(true);
    expect(await sessions.find(token)).toEqual(session);
    expect(session).toMatchObject({ userId: "usr_demo_adam", name: "Adam Soffer", email: "adam@example.test", role: "user", builderKey: "lpk_adams_own_key", authenticatedAt: T0 / 1000, startedAt: T0 / 1000, workspaceId: null });
    expect(session).not.toHaveProperty("operatorSource");
    expect(await sessions.find(`${BROWSER_TOKEN_PREFIX}a-token-nobody-was-given`)).toBeNull();
    expect(await sessions.find("a-cookie-sealed-the-old-way")).toBeNull();
  });

  it("keeps neither the token, the engine key, the name nor the email where a copy of the database could read them", async () => {
    const { sessions } = open();
    const { token } = await sessions.start({ identity: adam, builderKey: "lpk_adams_own_key" });
    const kept = await everythingKept();
    for (const secretThing of [token, "lpk_adams_own_key", "Adam Soffer", "adam@example.test"]) expect(kept).not.toContain(secretThing);
  });

  it("lasts for as long as it is used, and ends after thirty days without", async () => {
    const { clock, sessions } = open();
    const { token } = await sessions.start({ identity: adam, builderKey: null });
    // Used every three weeks for a year: never signed out.
    for (let visit = 0; visit < 17; visit += 1) {
      clock.now += 21 * DAY;
      const session = await sessions.find(token);
      expect(session, `visit ${visit}`).not.toBeNull();
      expect(session!.expiresAt).toBe(Math.floor((clock.now + IDLE_DAYS * DAY) / 1000));
    }
    clock.now += IDLE_DAYS * DAY - 1000;
    expect(await sessions.find(token)).not.toBeNull();
    clock.now += IDLE_DAYS * DAY;
    expect(await sessions.find(token)).toBeNull();
  });

  it("writes when it was last used at most once an hour", async () => {
    const { clock, sessions } = open();
    const { token } = await sessions.start({ identity: adam, builderKey: null });
    const lastUsed = async () => new Date((await rowsOf<{ last_used_at: string }>("browser_sessions"))[0]!.last_used_at).getTime();
    clock.now += 59 * 60_000;
    await sessions.find(token);
    expect(await lastUsed()).toBe(T0);
    clock.now += 2 * 60_000;
    await sessions.find(token);
    expect(await lastUsed()).toBe(clock.now);
  });

  it("ends an operator's session on the provider's word thirty days after sign-in, however much it is used", async () => {
    const { clock, sessions } = open();
    const vouched = await sessions.start({ identity: sam, operatorSource: "claim", builderKey: null });
    const granted = await sessions.start({ identity: { ...adam, role: "operator" }, operatorSource: "grant", builderKey: null });
    expect(vouched.session).toMatchObject({ role: "operator", operatorSource: "claim" });
    for (let day = 1; day < VOUCHED_DAYS; day += 1) {
      clock.now += DAY;
      expect(await sessions.find(vouched.token), `day ${day}`).not.toBeNull();
      expect(await sessions.find(granted.token), `day ${day}`).not.toBeNull();
    }
    clock.now += DAY;
    expect(await sessions.find(vouched.token)).toBeNull();
    // The team list is asked on every request, so a place it gave needs no such end.
    expect(await sessions.find(granted.token)).toMatchObject({ role: "operator", operatorSource: "grant" });
  });

  it("keeps a change to the person's standing and the account they work in", async () => {
    const { sessions } = open();
    const { token, session } = await sessions.start({ identity: adam, builderKey: null });
    expect(await sessions.save({ ...session, role: "operator", operatorSource: "grant", workspaceId: "wsp_studio" })).toBe(true);
    expect(await sessions.find(token)).toMatchObject({ role: "operator", operatorSource: "grant", workspaceId: "wsp_studio" });
    expect(await sessions.save({ ...session, role: "user", operatorSource: "grant", workspaceId: null })).toBe(true);
    const back = await sessions.find(token);
    expect(back).toMatchObject({ role: "user", workspaceId: null });
    expect(back).not.toHaveProperty("operatorSource");
  });

  it("ends one browser's session, or every one a person has, at once", async () => {
    const { sessions } = open();
    const laptop = await sessions.start({ identity: adam, builderKey: null });
    const desktop = await sessions.start({ identity: adam, builderKey: null });
    const tablet = await sessions.start({ identity: adam, builderKey: null });
    const someoneElse = await sessions.start({ identity: sam, builderKey: null });

    await sessions.end(laptop.token);
    expect(await sessions.find(laptop.token)).toBeNull();
    expect(await sessions.find(desktop.token)).not.toBeNull();
    expect(await sessions.save(laptop.session)).toBe(false);

    expect(await sessions.endAll("usr_demo_adam")).toBe(2);
    expect(await sessions.find(desktop.token)).toBeNull();
    expect(await sessions.find(tablet.token)).toBeNull();
    expect(await sessions.find(someoneElse.token)).not.toBeNull();
  });

  it("opens nothing once the session secret has changed", async () => {
    const { sessions } = open();
    const { token } = await sessions.start({ identity: adam, builderKey: null });
    const rotated = browserSessions(postgresBrowserSessionStore(testDatabase(), "t".repeat(32)), "t".repeat(32), () => T0);
    expect(await rotated.find(token)).toBeNull();
  });

  it("drops what has lapsed whenever someone signs in", async () => {
    const { clock, sessions } = open();
    await sessions.start({ identity: adam, builderKey: null });
    await sessions.start({ identity: sam, operatorSource: "claim", builderKey: null });
    clock.now += (IDLE_DAYS + 1) * DAY;
    await sessions.start({ identity: adam, builderKey: null });
    expect(await rowsOf("browser_sessions")).toHaveLength(1);
  });

  it("lists a person's browsers, most recently used first, marking the one asking and leaving out what has lapsed", async () => {
    const { clock, sessions } = open();
    const laptop = await sessions.start({ identity: adam, builderKey: null, userAgent: CHROME_MAC });
    clock.now += 10 * DAY;
    const phone = await sessions.start({ identity: adam, builderKey: null, userAgent: SAFARI_IPHONE });
    await sessions.start({ identity: sam, builderKey: null, userAgent: CHROME_MAC });
    clock.now += 5 * DAY;
    await sessions.find(laptop.token);

    expect(await sessions.list("usr_demo_adam", phone.session.id)).toEqual([
      { id: laptop.session.id, name: "Chrome on macOS", created_at: new Date(T0).toISOString(), last_used_at: new Date(clock.now).toISOString(), current: false },
      { id: phone.session.id, name: "Safari on iPhone", created_at: new Date(T0 + 10 * DAY).toISOString(), last_used_at: new Date(T0 + 10 * DAY).toISOString(), current: true },
    ]);
    expect(await sessions.list("usr_nobody", null)).toEqual([]);

    // The phone's browser isn't used again: thirty days on it is no longer signed in, and no longer listed.
    clock.now += 26 * DAY;
    expect((await sessions.list("usr_demo_adam", null)).map((entry) => entry.name)).toEqual(["Chrome on macOS"]);
  });

  it("signs out one of a person's browsers, and never someone else's", async () => {
    const { sessions } = open();
    const laptop = await sessions.start({ identity: adam, builderKey: null });
    const sams = await sessions.start({ identity: sam, builderKey: null });
    expect(await sessions.revoke("usr_demo_adam", sams.session.id)).toBe(false);
    expect(await sessions.revoke("usr_demo_adam", "web_nothing")).toBe(false);
    expect(await sessions.find(sams.token)).not.toBeNull();
    expect(await sessions.revoke("usr_demo_adam", laptop.session.id)).toBe(true);
    expect(await sessions.find(laptop.token)).toBeNull();
  });

  it("signs a person out everywhere else, keeping the browser that asked", async () => {
    const { sessions } = open();
    const here = await sessions.start({ identity: adam, builderKey: null });
    const [second, third, sams] = [await sessions.start({ identity: adam, builderKey: null }), await sessions.start({ identity: adam, builderKey: null }), await sessions.start({ identity: sam, builderKey: null })];
    expect(await sessions.revokeOthers("usr_demo_adam", here.session.id)).toBe(2);
    expect(await sessions.find(here.token)).not.toBeNull();
    expect(await sessions.find(second.token)).toBeNull();
    expect(await sessions.find(third.token)).toBeNull();
    expect(await sessions.find(sams.token)).not.toBeNull();
    // Asked from somewhere that is no browser, such as a phone: every browser goes.
    expect(await sessions.revokeOthers("usr_demo_adam", null)).toBe(1);
    expect(await sessions.find(here.token)).toBeNull();
  });
});

const CHROME_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
const SAFARI_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1";

describe("what a browser is called in its person's list", () => {
  it("is its name and its system, and nothing else it said", () => {
    expect(browserLabel(CHROME_MAC)).toBe("Chrome on macOS");
    expect(browserLabel(SAFARI_IPHONE)).toBe("Safari on iPhone");
    expect(browserLabel("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15")).toBe("Safari on macOS");
    expect(browserLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0")).toBe("Edge on Windows");
    expect(browserLabel("Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0")).toBe("Firefox on Linux");
    expect(browserLabel("Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36")).toBe("Chrome on Android");
    expect(browserLabel("Mozilla/5.0 (iPad; CPU OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/142.0.0.0 Mobile/15E148 Safari/604.1")).toBe("Chrome on iPad");
  });

  it("is plain where the browser says little or nothing", () => {
    expect(browserLabel(null)).toBe("A browser");
    expect(browserLabel("")).toBe("A browser");
    expect(browserLabel("curl/8.7.1")).toBe("A browser");
    expect(browserLabel("SomeAgent/1.0 (Windows NT 10.0)")).toBe("A browser on Windows");
  });
});
