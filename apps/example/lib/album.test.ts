import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined), set: (name: string, value: string) => jar.set(name, value) }) }));

import { followPicture, makePicture } from "../app/actions";
import { GET as picture } from "../app/pictures/[id]/route";
import { readAlbum, titled, withPostcard, type Postcard } from "./album";
import { seal, unseal } from "./seal";

const INSTANCE = "https://video.example";
let answers: Record<string, () => Response>;
let sent: Array<{ path: string; key: string | null }>;
const generation = (state: string, image: string | null = null) => () => Response.json({ id: "gen_1", state, image, artwork: { hues: [1, 2, 3] } });
const shown = (id: string) => picture(new Request(`https://postcard.example/pictures/${id}`), { params: Promise.resolve({ id }) });

beforeEach(() => {
  jar.clear();
  sent = [];
  vi.stubEnv("LIVEPEER_URL", INSTANCE);
  vi.stubEnv("LIVEPEER_API_KEY", "key");
  vi.stubEnv("APP_SECRET", "a-secret-of-at-least-32-characters");
  vi.spyOn(console, "error").mockImplementation(() => {});
  answers = {
    "/api/v1/studio": () => Response.json([{ kind: "image", modes: [{ value: "create", app: "maker", available: true }] }]),
    "/api/v1/generations": generation("queued"),
    "/api/v1/generations/gen_1": generation("succeeded", "/api/media/m_1"),
    "/api/media/m_1": () => new Response("bytes", { headers: { "content-type": "image/png" } }),
  };
  vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
    const { origin, pathname } = new URL(url);
    expect(origin).toBe(INSTANCE);
    sent.push({ path: pathname, key: new Headers(init?.headers).get("authorization") });
    return answers[pathname]!();
  });
});

describe("a postcard", () => {
  it("is made with the app's key and shown from the app's own address", async () => {
    expect(await makePicture("A harbour", "ref-1")).toEqual({ id: "gen_1", state: "making" });
    expect(await readAlbum()).toEqual([{ id: "gen_1", title: "A harbour", made: null }]);
    expect(await followPicture("gen_1")).toEqual({ id: "gen_1", state: "made" });
    expect(sent.every(({ key }) => key === "Bearer key")).toBe(true);
    const response = await shown("gen_1");
    expect([response.status, await response.text()]).toEqual([200, "bytes"]);
    // The file's address is the permission, so the key isn't sent with it.
    expect(sent.at(-1)).toEqual({ path: "/api/media/m_1", key: null });
  });

  it("is nobody else's to look at", async () => {
    await makePicture("A harbour", "ref-1");
    await followPicture("gen_1");
    jar.clear();
    sent = [];
    expect(await followPicture("gen_1")).toHaveProperty("problem");
    expect((await shown("gen_1")).status).toBe(404);
    expect(sent).toEqual([]);
  });

  it("leaves the album when it fails or is gone, and not when the instance is down", async () => {
    for (const gone of [generation("failed"), () => Response.json({ error: { message: "Not found" } }, { status: 404 })]) {
      await makePicture("A harbour", "ref-1");
      answers["/api/v1/generations/gen_1"] = () => new Response(null, { status: 502 });
      await expect(followPicture("gen_1")).rejects.toThrow();
      expect(await readAlbum()).toHaveLength(1);
      answers["/api/v1/generations/gen_1"] = gone;
      expect(await followPicture("gen_1")).toHaveProperty("problem");
      expect(await readAlbum()).toEqual([]);
    }
  });

  it("never passes on what the instance says about the key", async () => {
    answers["/api/v1/generations"] = () => Response.json({ error: { message: "This Livepeer account is out of credits" } }, { status: 402 });
    expect(JSON.stringify(await makePicture("A harbour", "ref-1"))).not.toMatch(/livepeer|credit|account/i);
    answers["/api/v1/generations"] = () => Response.json({ error: { message: "Say it differently" } }, { status: 400 });
    expect(await makePicture("A harbour", "ref-1")).toMatchObject({ problem: expect.stringContaining("another way") as string });
  });
});

describe("the album", () => {
  it("fits in one cookie with the longest titles there can be", () => {
    const card = (n: number): Postcard => ({ id: `gen_${String(n).padStart(32, "0")}`, title: titled("港".repeat(1500)), made: { image: `/api/media/${"m".repeat(40)}`, hues: [200, 240, 40] } });
    const album = Array.from({ length: 20 }, (_, n) => card(n)).reduce<Postcard[]>(withPostcard, []);
    expect(album[0]!.id).toBe(card(19).id);
    expect(seal(album, "secret").length).toBeLessThan(4000);
  });

  it("opens only with the secret it was sealed with, and only unchanged", () => {
    const value = seal(["a"], "one");
    expect(unseal(value, "one")).toEqual(["a"]);
    expect(unseal(value, "two")).toBeNull();
    // Never the character already there: a fixed ending is sometimes the one the value has.
    expect(unseal(`${value.startsWith("A") ? "B" : "A"}${value.slice(1)}`, "one")).toBeNull();
    expect(unseal("nonsense", "one")).toBeNull();
  });
});
