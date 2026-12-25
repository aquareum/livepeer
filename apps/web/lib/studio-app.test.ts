import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { passToStudio, studioAddress, studioCallback } from "./studio-app";

vi.mock("server-only", () => ({}));

const ORIGIN = "https://video.example";
const STUDIO = "http://127.0.0.1:3301";
const ask = (path: string, headers: Record<string, string> = {}, init: { method?: string } = {}) => new NextRequest(`http://0.0.0.0:3000${path}`, { ...init, headers });
/** What a rewrite sends on, which Next.js keeps in the answer's own headers. */
const sent = (response: Response, name: string) => response.headers.get(`x-middleware-request-${name}`);

beforeEach(() => vi.stubEnv("STUDIO_URL", `${STUDIO}/`));
afterEach(() => vi.unstubAllEnvs());

describe("Studio running beside the instance", () => {
  it("is off until it has an address", () => {
    expect(studioAddress()).toBe(STUDIO);
    expect(studioCallback(ORIGIN)).toBe("https://video.example/studio/callback");
    vi.stubEnv("STUDIO_URL", "");
    expect(studioAddress()).toBeNull();
    expect(studioCallback(ORIGIN)).toBeNull();
  });

  it("is passed what was asked for, and told the address people use", () => {
    const response = passToStudio(ask("/studio/library?type=video", { "x-livepeer-origin": "https://elsewhere.example" }), STUDIO, ORIGIN, false);
    expect(response.headers.get("x-middleware-rewrite")).toBe(`${STUDIO}/studio/library?type=video`);
    expect(sent(response, "x-livepeer-origin")).toBe(ORIGIN);
  });

  it("is never sent the instance's own cookies, or a key", () => {
    const response = passToStudio(ask("/studio", { cookie: "aq_session=secret; theme=light; studio_session=theirs", authorization: "Bearer lpk_secret" }), STUDIO, ORIGIN, true);
    expect(sent(response, "cookie")).toBe("theme=light; studio_session=theirs");
    expect(sent(response, "authorization")).toBeNull();
    expect(sent(passToStudio(ask("/studio", { cookie: "aq_session=secret" }), STUDIO, ORIGIN, false), "cookie")).toBeNull();
  });

  it("signs in someone who is already signed in to the instance, and brings them back to the page they asked for", () => {
    const to = (path: string, headers?: Record<string, string>, init?: { method?: string }) => passToStudio(ask(path, headers, init), STUDIO, ORIGIN, true).headers.get("location");
    expect(to("/studio/library?type=video")).toBe(`${ORIGIN}/studio/sign-in?next=%2Fstudio%2Flibrary%3Ftype%3Dvideo`);
    // Already there, on the way there, or not a page.
    expect(to("/studio/library", { cookie: "studio_session=theirs" })).toBeNull();
    for (const door of ["sign-in", "callback", "signed-out", "ended"]) expect(to(`/studio/${door}`)).toBeNull();
    expect(to("/studio/_next/static/a.js")).toBeNull();
    expect(to("/studio", { "sec-fetch-dest": "empty" })).toBeNull();
    expect(to("/studio", {}, { method: "POST" })).toBeNull();
  });

  it("takes the instance's session cookie with it when someone signs out, and not for another site", () => {
    const cookies = (origin: string) => passToStudio(ask("/studio/sign-out", { origin }, { method: "POST" }), STUDIO, ORIGIN, true).headers.get("set-cookie");
    expect(cookies(ORIGIN)).toContain("aq_session=;");
    expect(cookies("https://elsewhere.example")).toBeNull();
  });
});
