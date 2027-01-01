import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { OWN, SIGNED_IN, fileName, isOwn, isWeb, productAt, signInState } from "./addresses.ts";
import { openFrontDoor } from "./front-door.ts";
import { keepWhere, keptWhere } from "./where.ts";
import { SMALLEST, keepBounds, keptBounds, keptSecret, type Keychain } from "./kept.ts";

const dir = mkdtempSync(path.join(tmpdir(), "desktop-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("where an address leads", () => {
  it("is Studio only at its own address", () => {
    expect(isOwn(`${OWN}/studio`)).toBe(true);
    for (const other of ["http://localhost:47101/studio", "https://localhost:47100/studio", "http://localhost:47100.example.com/", "nonsense"]) expect(isOwn(other), other).toBe(false);
  });
  it("is in Studio, in the console or in neither", () => {
    expect([`${OWN}/studio/library`, `${OWN}/console`, `${OWN}/sign-in`, `${OWN}/studios`, "https://video.example.com/studio"].map(productAt)).toEqual(["studio", "console", null, null, null]);
  });
  it("is handed to the browser only when it is the web", () => {
    for (const web of ["https://video.example.com/console", "http://localhost:3100/", "http://127.0.0.1:3100/"]) expect(isWeb(web), web).toBe(true);
    for (const other of ["http://video.example.com/", "file:///etc/passwd", "javascript:alert(1)", "ms-settings:", "smb://host/share", ""]) expect(isWeb(other), other).toBe(false);
  });
  it("is a sign-in when it comes back to this app", () => {
    const back = `http://127.0.0.1:5000${SIGNED_IN}`;
    const page = (to: string, state = "&state=s1") => `https://video.example.com/connect/approve?redirect_uri=${encodeURIComponent(to)}${state}`;
    expect(signInState(page(back), back)).toBe("s1");
    expect(signInState(page("http://127.0.0.1:5001/studio/signed-in"), back)).toBeNull();
    expect(signInState(page(back, ""), back)).toBeNull();
  });
  it("gives a saved file a name that stays in its folder", () => {
    expect(fileName("harbour.mp4")).toBe("harbour.mp4");
    expect(fileName("../../.ssh/keys")).not.toMatch(/^\.|[/\\]/);
    expect([fileName(""), fileName(undefined), fileName("...")]).toEqual(["Livepeer", "Livepeer", "Livepeer"]);
  });
});

describe("which gateway it opens", () => {
  it("is its own for someone new, and the one they had for anyone who used the app before", () => {
    const [chosen, before] = [path.join(dir, "not-made-yet", "gateway-used"), path.join(dir, "used-before")];
    expect(keptWhere(chosen, before)).toBe("sample");
    writeFileSync(before, "x");
    expect(keptWhere(chosen, before)).toBe("elsewhere");
    keepWhere(chosen, "real");
    expect(keptWhere(chosen, before)).toBe("real");
    keepWhere(chosen, "elsewhere");
    expect(keptWhere(chosen, before)).toBe("elsewhere");
  });
});

describe("the way back from signing in", () => {
  const asHost = (address: string, host: string) => new Promise<number>((done, fail) => request(address, { headers: { host } }, (answer) => done(answer.resume().statusCode ?? 0)).on("error", fail).end());

  it("lets in the answer that is waited for, once", async () => {
    const answers: string[] = [];
    const door = await openFrontDoor((query) => void answers.push(query));
    try {
      const come = async (query: string) => (await fetch(`${door.address}${query}`)).status;
      expect(await come("?state=s1&code=c")).toBe(400);
      door.expect("s1");
      expect(await come("?state=other&code=c")).toBe(400);
      expect(await asHost(`${door.address}?state=s1&code=c`, "evil.example")).toBe(404);
      expect((await fetch(`${new URL(door.address).origin}/studio?state=s1`)).status).toBe(404);
      expect(await come("?state=s1&code=c")).toBe(200);
      expect(await come("?state=s1&code=c")).toBe(400);
      door.expect("s2");
      door.forget();
      expect(await come("?state=s2&code=c")).toBe(400);
      expect(answers).toEqual(["?state=s1&code=c"]);
    } finally {
      door.close();
    }
  });
});

describe("what is kept on the computer", () => {
  const turned = (text: string) => [...text].reverse().join("");
  const keychain = (works: boolean): Keychain => ({ isAsyncEncryptionAvailable: async () => works, encryptStringAsync: async (text) => Buffer.from(turned(text)), decryptStringAsync: async (sealed) => ({ result: turned(sealed.toString()) }) });

  it("is one secret, sealed by the keychain where there is one", async () => {
    const file = path.join(dir, "sealed");
    const secret = await keptSecret(file, keychain(true));
    expect(secret).toHaveLength(43);
    expect(await keptSecret(file, keychain(true))).toBe(secret);
    expect(readFileSync(file, "utf8")).not.toContain(secret);
    if (process.platform !== "win32") expect(statSync(file).mode & 0o777).toBe(0o600);
  });
  it("is another secret when the old one can't be read", async () => {
    const file = path.join(dir, "lost");
    writeFileSync(file, "nonsense");
    const secret = await keptSecret(file, keychain(false));
    expect(secret).toHaveLength(43);
    expect(await keptSecret(file, keychain(false))).toBe(secret);
  });
  it("is nothing when the keychain refuses, and the app still opens", async () => {
    const file = path.join(dir, "refused");
    const refuses = { ...keychain(true), encryptStringAsync: () => Promise.reject(new Error("no")) };
    expect(await keptSecret(file, refuses)).toHaveLength(43);
    expect(() => readFileSync(file)).toThrow();
  });
  it("is where the window was, while a screen still shows it", () => {
    const file = path.join(dir, "window");
    const screens = [{ x: 0, y: 0, width: 1600, height: 1000 }];
    expect(keptBounds(file, screens)).toMatchObject({ width: 1280 });
    keepBounds(file, { x: 40, y: 40, width: 1000, height: 100 });
    expect(keptBounds(file, screens)).toEqual({ x: 40, y: 40, width: 1000, height: SMALLEST.height });
    keepBounds(file, { x: 3000, y: 40, width: 1000, height: 700 });
    expect(keptBounds(file, screens)).not.toHaveProperty("x");
  });
});
