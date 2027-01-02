import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined) }) }));

import { Refused, characters, conversation, createConversation, library, quote, remove, report, signedOut, updateCharacter, wordsFor } from "./api";
import { SESSION_COOKIE, sealedTokens } from "./session";

let answer: () => Response;
let sent: Array<{ method: string; path: string; token: string | null; body: unknown }>;

beforeEach(() => {
  vi.stubEnv("LIVEPEER_URL", "https://video.example");
  vi.stubEnv("APP_SECRET", "a-secret-of-at-least-32-characters");
  jar.clear();
  jar.set(SESSION_COOKIE, sealedTokens({ instance: "https://video.example", app: "http://localhost:3300", inside: null, chosen: false }, { access: "token", refresh: "r", expiresAt: Date.now() + 60_000, clientId: "app" }));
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

  it("says which workspace its page was drawn for when it spends, and only then", async () => {
    const named: Array<string | null> = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      named.push(new Headers(init.headers).get("livepeer-workspace"));
      return Response.json([]);
    });
    await createConversation({ text: "What happens?", app: null, attachment_ids: [], aspect: "16:9", duration_seconds: 5 }, "wsp_1");
    await library();
    expect(named).toEqual(["wsp_1", null]);
  });

  it("deletes and reports an item, and starts a conversation, by the ids it was given", async () => {
    answer = () => Response.json({ deleted: true, id: "c1" });
    expect(await remove("m/1")).toBe(true);
    await report("m1", "other", null);
    await createConversation({ text: "What happens?", app: null, attachment_ids: ["m1"], aspect: "16:9", duration_seconds: 5 }, null);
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

  it("asks as a guest only what anyone may", async () => {
    jar.clear();
    await characters("public");
    await quote({ kind: "video", app: "text-to-video", prompt: "x", aspect: "16:9", duration_seconds: 5, resolution: "720p" });
    expect(sent).toEqual([
      { method: "GET", path: "/characters?scope=public", token: null, body: null },
      { method: "GET", path: "/generations/quote?kind=video&app=text-to-video&duration_seconds=5&resolution=720p", token: null, body: null },
    ]);
  });

  it("reads something that isn't there as nothing, and says which site a picture inside an answer is on", async () => {
    answer = () => Response.json({ error: { message: "Conversation not found" } }, { status: 404 });
    expect(await conversation("gone")).toBeNull();
    answer = () => Response.json({ slug: "wren", image: "/api/media/m9", pictures: [{ id: "m9", url: "/api/media/m9" }], greeting: "/not an address" });
    expect(await updateCharacter("wren", { name: "Wren" })).toMatchObject({ image: "https://video.example/api/media/m9", pictures: [{ url: "https://video.example/api/media/m9" }], greeting: "/not an address" });
  });

  it("shows a refusal in the instance's words, and never a fault's", () => {
    expect(wordsFor(new Refused(403, "Your role doesn't allow that.", "role"))).toBe("Your role doesn't allow that.");
    expect(wordsFor(new Refused(503, "Nobody offers that right now.", "not_available"))).toBe("Nobody offers that right now.");
    for (const fault of [new Refused(500, "null is not an object"), new Refused(400, "The engine refused or failed this request.", "engine_error"), new Refused(401, "Sign in first.", "signed_out"), new Error("socket hang up")]) expect(wordsFor(fault)).toBeNull();
  });
});
