import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.stubEnv("MOCK_ONLY", "1");

import { GET as callback } from "@/app/auth/callback/route";
import { GET as start } from "@/app/auth/start/route";

import { useTestDatabase } from "../data/testing";
import { FLOW_COOKIE, SESSION_COOKIE, readSessionValue, startSession } from "./session";
import { signInChangeEnd, signInChangeIn, signInChangePath, signInMethodsOf } from "./sign-in-methods";

useTestDatabase();
afterAll(() => vi.unstubAllEnvs());

const HERE = "http://localhost:3100";
const PAGE = "/console/account/security";
const sam = { userId: "usr_demo_sam", name: "Sam Whitfield", email: "sam@example.test", role: "operator" as const };
const priya = { userId: "usr_demo_priya", name: "Priya Raman", email: "priya@example.test", role: "user" as const };

describe("a change to how someone signs in", () => {
  it("is one of three, and an id that isn't one is never passed on", () => {
    const asked = (query: string) => signInChangeIn(new URLSearchParams(query));
    expect(asked("change=add_passkey")).toEqual({ kind: "add_passkey" });
    expect(asked("change=change_password")).toEqual({ kind: "change_password" });
    expect(asked("change=remove_passkey&id=5b1d-cred_9")).toEqual({ kind: "remove_passkey", id: "5b1d-cred_9" });
    for (const query of ["", "change=delete_account", "change=remove_passkey", "change=remove_passkey&id=a:b", "change=remove_passkey&id=a%20b"]) expect(asked(query), query).toBeNull();
  });

  it("ends as the provider says, and only its own word for success counts as done", () => {
    const ended = (query: string) => signInChangeEnd(new URLSearchParams(query));
    expect([ended("kc_action_status=success"), ended("kc_action_status=cancelled"), ended("kc_action_status=error"), ended("")]).toEqual(["done", "cancelled", "failed", "failed"]);
  });

  it("says how it ended on the page it began on, keeping what the address already said", () => {
    expect(signInChangePath(`${PAGE}?tab=1&end=old`, "add_passkey", "done")).toBe(`${PAGE}?tab=1&end=done&change=add_passkey`);
  });
});

describe("going to the provider to change it", () => {
  let cookies: Record<string, string>;
  const ask = (route: typeof start, address: string) => route(new NextRequest(new URL(address, HERE), { headers: { host: "localhost:3100", cookie: Object.entries(cookies).map(([name, value]) => `${name}=${value}`).join("; ") } }));
  const begin = async (query: string) => {
    const response = await ask(start, `/auth/start?${query}&next=${encodeURIComponent(PAGE)}`);
    const flow = response.cookies.get(FLOW_COOKIE)?.value;
    if (flow) cookies[FLOW_COOKIE] = flow;
    return new URL(response.headers.get("location")!, HERE);
  };
  const passkeys = async (userId: string) => (await signInMethodsOf(userId)).methods.filter(({ kind }) => kind === "passkey").length;

  beforeAll(() => {
    cookies = {};
  });

  it("comes back to the page with the change made, as the same person", async () => {
    cookies = { [SESSION_COOKIE]: (await startSession(sam, { builderKey: null })).token };
    const before = await passkeys(sam.userId);
    const target = await begin("change=add_passkey");
    const back = await ask(callback, target.pathname + target.search);
    expect(new URL(back.headers.get("location")!).search).toBe("?change=add_passkey&end=done");
    expect(await passkeys(sam.userId)).toBe(before + 1);
    expect((await readSessionValue(back.cookies.get(SESSION_COOKIE)?.value))?.userId).toBe(sam.userId);
  });

  it("never hands the browser to somebody else who answered at the provider", async () => {
    const mine = (await startSession(sam, { builderKey: null })).token;
    cookies = { [SESSION_COOKIE]: mine };
    const target = await begin("change=change_password");
    const theirs = (await startSession(priya, { builderKey: null })).token;
    cookies[SESSION_COOKIE] = theirs;
    const back = await ask(callback, target.pathname + target.search);
    expect(new URL(back.headers.get("location")!).search).toBe("?change=change_password&end=other");
    expect(back.cookies.get(SESSION_COOKIE)).toBeUndefined();
    expect((await readSessionValue(theirs))?.userId).toBe(priya.userId);
  });

  it("begins nothing for someone who isn't signed in, or for a change there is no such thing as", async () => {
    cookies = {};
    expect((await begin("change=add_passkey")).pathname).toBe(PAGE);
    cookies = { [SESSION_COOKIE]: (await startSession(sam, { builderKey: null })).token };
    expect((await begin("change=delete_account")).pathname).toBe(PAGE);
    expect(cookies[FLOW_COOKIE]).toBeUndefined();
  });
});
