import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { apiFor, workspaceOf } from "../api";
import { emptyDatabase, useTestDatabase } from "../data/testing";
import { paymentProvider } from "../operator/client";
import { operators } from "../operators";
import { companyWorkspaces, openTeamFirst } from "../workspaces";
import { keptWorkspaces } from "./index";

/** A real instance with `WORKSPACES=1`, against an engine that answers the few things asked of it here. */
const dir = mkdtempSync(path.join(tmpdir(), "livepeer-workspaces-"));
const engine = { allocations: new Map<string, number>(), keys: new Map<string, string>(), sentWith: [] as string[] };
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const usd = (amount: number) => ({ amount: String(amount), currency: "USD" });

async function engineAnswers(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : input);
  const method = init?.method ?? "GET";
  const body = init?.body ? (JSON.parse(String(init.body)) as { actor_id?: string; amount?: { amount: string } }) : {};
  const actor = /\/actors\/([^/]+)\/allocation/.exec(url.pathname)?.[1];
  const sent = new Headers(init?.headers).get("authorization")?.replace("Bearer ", "");
  if (sent?.startsWith("lpk_")) engine.sentWith.push(sent);
  if (url.pathname === "/v1/allowance") {
    // Asked by the operator about someone, or by an account about itself.
    const id = url.searchParams.get("actor_id") ?? engine.keys.get(sent ?? "") ?? "";
    const held = engine.allocations.get(id);
    return held === undefined ? answer({ error: "none" }, 404) : answer({ allocation_id: `alc_${id}`, actor_id: id, status: "active", granted: usd(held), spent: usd(0), available: usd(held) });
  }
  if (actor && method === "POST") {
    engine.allocations.set(decodeURIComponent(actor), (engine.allocations.get(decodeURIComponent(actor)) ?? 0) + Number(body.amount?.amount));
    return answer({});
  }
  if (url.pathname === "/v1/keys" && method === "POST") {
    const token = `lpk_${body.actor_id}`;
    engine.keys.set(token, String(body.actor_id));
    return answer({ key: { key_id: `key_${body.actor_id}` }, token, replayed: false });
  }
  if (url.pathname === "/v1/clearinghouse/grant") return answer({ tenant_id: "tenant_1", name: "Test", total: usd(100), spent: usd(0), allocated_unspent: usd(0) });
  return answer({ error: "not asked of this engine" }, 404);
}

const sam = { userId: "usr_sam", name: "Sam Whitfield", email: "sam@example.test" };
const jo = { userId: "usr_jo", name: "Jo Rivera", email: "jo@example.test" };

useTestDatabase();
beforeAll(() => {
  const configFile = path.join(dir, "instance.config.json");
  writeFileSync(configFile, JSON.stringify({ name: "Test", surfaces: { app: true, console: true, api: true, mcp: false }, auth: { provider: "oidc", oidc: { issuer: "https://id.example.test", clientId: "web" } }, payments: { provider: "batteries", mode: "merchant" } }));
  for (const [name, value] of Object.entries({ INSTANCE_CONFIG: configFile, MOCK_ONLY: "", WORKSPACES: "1", ENGINE_URL: "http://engine.test", ENGINE_READER_TOKEN: "reader", ENGINE_ADMIN_TOKEN: "admin", BUILDER_API_KEY: "", SESSION_SECRET: "a-session-secret-for-the-workspace-tests" })) vi.stubEnv(name, value);
  vi.stubGlobal("fetch", vi.fn(engineAnswers));
});
beforeEach(async () => {
  await emptyDatabase();
  engine.allocations.clear();
  engine.sentWith.length = 0;
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

describe("workspaces on a real instance", () => {
  it("starts whoever runs it in the team's, and a customer in their own", async () => {
    await operators().claim(sam);
    await openTeamFirst();
    const [team] = await companyWorkspaces();
    expect(team).toMatchObject({ name: "My team", owner_id: "usr_sam", paid_by: "instance" });
    expect(await workspaceOf(sam)).toBe(team!.id);
    expect(await workspaceOf(jo)).toBe("usr_jo");
  });

  it("gives one that is made an account of its own with nothing in it, and pays from that whoever is working", async () => {
    await workspaceOf(jo);
    const client = await apiFor({ id: "usr_jo", name: "Jo Rivera" }, "offered", "usr_jo", false, "lpk_jo");
    const made = (await client.createWorkspace("Studio")).data;
    expect(engine.allocations.get(made.id)).toBe(0);
    await (await paymentProvider()).budgets.topUpAllocation(made.id, { amount: "25", currency: "USD" }, crypto.randomUUID());

    const inside = await apiFor({ id: "usr_jo", name: "Jo Rivera" }, "offered", made.id, false, "lpk_jo");
    // $25 at the network's price, in what a customer pays here.
    expect(await inside.getCreditBalance()).toMatchObject({ source: "live", data: { allowance: { granted: "32.5", available: "32.5" } } });
    expect(new Set(engine.sentWith)).toEqual(new Set([`lpk_${made.id}`]));
  });

  it("lets nobody delete their account out from under people they work with", async () => {
    await workspaceOf(jo);
    await workspaceOf(sam);
    const studio = await keptWorkspaces().create({ name: "Studio", ownerId: "usr_jo" });
    await keptWorkspaces().acceptInvitation((await keptWorkspaces().invite(studio.id, { email: null, role: "member", invitedBy: "usr_jo" })).token, "usr_sam");
    const client = await apiFor({ id: "usr_jo", name: "Jo Rivera" }, "offered", "usr_jo", false, null);
    await expect(client.deleteAccount()).rejects.toThrow("Hand over the workspaces you own first");
    await keptWorkspaces().removeMember(studio.id, "usr_sam");
    await client.deleteAccount();
    expect((await keptWorkspaces().list()).map(({ id }) => id)).toEqual(["usr_sam"]);
  });
});
