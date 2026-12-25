import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined) }) }));

import { ask, library, remove, report, signedOut } from "./api";
import { SESSION_COOKIE, sealed } from "./session";

let answer: () => Response;
let sent: Array<{ method: string; path: string; token: string | null; body: unknown }>;

beforeEach(() => {
  vi.stubEnv("LIVEPEER_URL", "https://video.example");
  vi.stubEnv("APP_SECRET", "a-secret-of-at-least-32-characters");
  jar.clear();
  jar.set(SESSION_COOKIE, sealed({ access: "token", refresh: "r", expiresAt: Date.now() + 60_000, clientId: "app" }));
  sent = [];
  answer = () => Response.json([]);
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    sent.push({ method: init.method!, path: url.replace("https://video.example/api/v1", ""), token: new Headers(init.headers).get("authorization"), body: init.body ? JSON.parse(String(init.body)) : null });
    return answer();
  });
});

describe("what Studio asks the public API", () => {
  it("looks through the library as the person, and says which site a file is on", async () => {
    answer = () => Response.json([{ id: "m1", image: "/api/media/m1", video: null }, { id: "m2", image: null, video: "https://files.example/m2.mp4" }]);
    expect(await library({ query: "a pier & lights", kind: "video" })).toMatchObject([{ image: "https://video.example/api/media/m1", video: null }, { image: null, video: "https://files.example/m2.mp4" }]);
    expect(sent).toEqual([{ method: "GET", path: "/library?query=a+pier+%26+lights&kind=video", token: "Bearer token", body: null }]);
    await library({ query: "  " });
    expect(sent.at(-1)!.path).toBe("/library");
  });

  it("deletes, reports and asks about an item by its id", async () => {
    answer = () => Response.json({ deleted: true, id: "c1" });
    expect(await remove("m/1")).toBe(true);
    await report("m1", "other", null);
    await ask("What happens?", { id: "m1", aspect: "16:9", duration_seconds: null });
    expect(sent.map(({ method, path, body }) => ({ method, path, body }))).toEqual([
      { method: "DELETE", path: "/library/m%2F1", body: null },
      { method: "POST", path: "/library/m1/report", body: { reason: "other" } },
      { method: "POST", path: "/conversations", body: { text: "What happens?", attachment_ids: ["m1"], aspect: "16:9", duration_seconds: 5 } },
    ]);
  });

  it("tells being signed out from being refused and from an instance that is down", async () => {
    const failing = async () => library().then(() => null, (cause: unknown) => cause);
    answer = () => Response.json({ error: { message: "No" } }, { status: 401 });
    expect(signedOut(await failing())).toBe(true);
    answer = () => Response.json({ error: { message: "No" } }, { status: 403 });
    expect(signedOut(await failing())).toBe(false);
    answer = () => new Response("down", { status: 502 });
    expect(signedOut(await failing())).toBe(false);
    jar.clear();
    sent = [];
    expect(signedOut(await failing())).toBe(true);
    expect(sent).toEqual([]);
  });
});
