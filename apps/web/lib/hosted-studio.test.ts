import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const jar = vi.hoisted(() => ({ session: undefined as string | undefined }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "localhost:3100" }), cookies: async () => ({ get: () => (jar.session ? { value: jar.session } : undefined) }) }));

import { OPTIONS as beforeUpload } from "../app/api/storage/[...key]/route";
import { POST as register } from "../app/api/oauth/register/route";
import { GET as callback } from "../app/auth/callback/route";
import { GET as start } from "../app/auth/start/route";
import ApprovePage from "../app/connect/approve/page";
import AllowStudioPage from "../app/connect/studio/page";
import { invitationBeyond, methodPressed } from "./agents/sign-in-params";
import { trustedApps } from "./agents/trusted";
import { startSession } from "./auth/session";
import { emptyDatabase, useTestDatabase } from "./data/testing";
import { personInvitations } from "./invitations";
import { allowStudioAction } from "./operators/allow-studio";

/** The Studio at an address of its own, being let in by an owner and signing people in (`docs/any-gateway.md`). */
const ORIGIN = "http://localhost:3100";
const STUDIO = "https://studio.example";
const CALLBACK = `${STUDIO}/studio/callback`;
const HOURS = 3600;
const dir = mkdtempSync(path.join(tmpdir(), "livepeer-hosted-studio-"));

useTestDatabase();
beforeAll(() => {
  const config = path.join(dir, "instance.config.json");
  writeFileSync(config, JSON.stringify({ name: "Acme", surfaces: { app: true, console: true, api: false, mcp: false }, auth: { provider: "mock", signUp: "invite", methods: ["google", "email"] } }));
  vi.stubEnv("INSTANCE_CONFIG", config);
  vi.stubEnv("MOCK_ONLY", "1");
  vi.stubEnv("SESSION_SECRET", "a-session-secret-for-the-hosted-studio-tests");
  vi.stubEnv("HOSTED_STUDIO_URL", `${STUDIO}/`);
});
beforeEach(async () => {
  await emptyDatabase();
  jar.session = undefined;
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const signedIn = async (role: "user" | "operator", hoursAgo = 0) => {
  jar.session = (await startSession({ userId: `usr_${role}`, name: "Ola", email: null, role }, { builderKey: null, authenticatedAt: Math.floor(Date.now() / 1000) - hoursAgo * HOURS, ...(role === "operator" ? { operatorSource: "claim" as const } : {}) })).token;
};
const introduced = async (uri = CALLBACK) => (await (await register(new NextRequest(`${ORIGIN}/api/oauth/register`, { method: "POST", headers: { host: "localhost:3100" }, body: JSON.stringify({ client_name: "Studio", redirect_uris: [uri] }) }))).json()) as { client_id: string; trusted: boolean };
const asking = async (more: Record<string, string> = {}, uri = CALLBACK) => ({ response_type: "code", client_id: (await introduced(uri)).client_id, redirect_uri: uri, state: "s1", code_challenge: "a".repeat(43), code_challenge_method: "S256", resource: `${ORIGIN}/api/v1`, ...more });
/** Where a page sends someone, or null when it shows something. */
const sentTo = async (page: Promise<unknown>): Promise<URL | null> =>
  page.then(() => null, (cause: { digest?: string }) => {
    const [kind, , to = ""] = (cause.digest ?? "").split(";");
    if (kind !== "NEXT_REDIRECT") throw cause;
    return new URL(to, ORIGIN);
  });
const approve = async (params: Record<string, string>) => sentTo(ApprovePage({ searchParams: Promise.resolve(params) }));

describe("letting it in", () => {
  it("is one press by an owner, for its exact address, and is written in the list of apps", async () => {
    await signedIn("operator");
    expect((await introduced()).trusted).toBe(false);
    expect((await approve(await asking()))?.pathname).toBe("/connect/studio");
    expect(await allowStudioAction()).toEqual({ ok: true });
    expect(await allowStudioAction()).toEqual({ ok: true });
    expect(await trustedApps().list()).toMatchObject([{ name: "Livepeer Studio", redirect_uri: CALLBACK }]);
    expect((await introduced()).trusted).toBe(true);
    const back = await approve(await asking());
    expect(back?.origin).toBe(STUDIO);
    expect(back?.searchParams.get("code")).toBeTruthy();
  });

  it("is refused to anyone else, who goes back to read that it isn't let in", async () => {
    await signedIn("user");
    await expect(allowStudioAction()).rejects.toThrow("Operator role required");
    const back = await approve(await asking());
    expect(`${back?.origin}${back?.pathname}`).toBe(CALLBACK);
    expect(back?.searchParams.get("error")).toBe("not_allowed");
    expect(await trustedApps().list()).toEqual([]);
  });

  it("asks for a recent sign-in", async () => {
    await signedIn("operator", 9);
    await expect(allowStudioAction()).rejects.toThrow("Sign in again");
    expect((await sentTo(AllowStudioPage()))?.pathname).toBe("/auth/start");
  });

  it("doesn't offer another app the same way, nor send anyone to it", async () => {
    await signedIn("operator");
    expect(await approve(await asking({}, "https://other.example/studio/callback"))).toBeNull();
  });
});

describe("signing in through it", () => {
  const pressed = (method: string) => methodPressed(new URLSearchParams({ login_method: method }), ["google", "email", "passkey"]);

  it("goes straight to a method that was pressed, and to the instance's page for one that needs something typed", async () => {
    expect(["google", "apple", "email", "passkey", "operator", "nonsense"].map(pressed)).toEqual(["google", null, null, null, null, null]);
    const google = await approve(await asking({ login_method: "google" }));
    expect(google?.pathname).toBe("/auth/start");
    expect(google?.searchParams.get("method")).toBe("google");
    expect(google?.searchParams.get("next")).toMatch(/^\/connect\/approve\?/);
    expect(google?.searchParams.get("next")).not.toContain("login_method");
    expect((await approve(await asking({ login_method: "email" })))?.pathname).toBe("/sign-in");
  });

  const finished = async (next: string) => {
    const begun = await start(new NextRequest(`${ORIGIN}/auth/start?${new URLSearchParams({ method: "email", email: "ola@new.example.test", next })}`, { headers: { host: "localhost:3100" } }));
    const done = await callback(new NextRequest(begun.headers.get("location")!, { headers: { host: "localhost:3100", cookie: `aq_auth_flow=${begun.cookies.get("aq_auth_flow")!.value}` } }));
    return { to: new URL(done.headers.get("location")!), session: done.cookies.get("aq_session")?.value };
  };
  const letIn = () => trustedApps().add({ userId: "usr_operator", name: "Ola" }, { name: "Livepeer Studio", redirectUri: CALLBACK }, ORIGIN);

  it("sends someone with no account and no invitation back to it, signed in to nothing", async () => {
    await letIn();
    const { to, session } = await finished(`/connect/approve?${new URLSearchParams(await asking())}`);
    expect(`${to.origin}${to.pathname}`).toBe(CALLBACK);
    expect(Object.fromEntries(to.searchParams)).toEqual({ error: "invitation_required", state: "s1", iss: ORIGIN });
    expect(session).toBeFalsy();
  });

  it("never sends them to an app nobody let in", async () => {
    const { to } = await finished(`/connect/approve?${new URLSearchParams(await asking({}, "https://other.example/studio/callback"))}`);
    expect(`${to.origin}${to.pathname}`).toBe(`${ORIGIN}/sign-in`);
  });

  it("lets a new person in with an invitation opened in it, and takes them on to it", async () => {
    await letIn();
    const invitation = await personInvitations().create({ label: "Beta", by: null });
    const next = `/connect/approve?${new URLSearchParams(await asking({ invitation: invitation.path.replace("/invite/", "") }))}`;
    expect(invitationBeyond(next)).toBe(invitation.path.replace("/invite/", ""));
    const { to, session } = await finished(next);
    expect(to.pathname).toBe("/connect/approve");
    expect(session).toBeTruthy();
    expect((await personInvitations().list())[0]?.used).toBe(1);
  });
});

it("lets a page on another site send a file to its signed address", () => {
  expect(beforeUpload().headers.get("access-control-allow-origin")).toBe("*");
});
