import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { apiFor, workspaceOf } from "../api";
import { emptyDatabase, useTestDatabase } from "../data/testing";
import { instanceMedia } from "../media";
import { paymentProvider } from "../operator/client";
import { operators } from "../operators";
import { authenticate } from "../public-api/auth";
import { companyWorkspaces, openTeamFirst, teamAccounts } from "../workspaces";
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
  for (const [name, value] of Object.entries({ INSTANCE_CONFIG: configFile, DATA_DIR: dir, MOCK_ONLY: "", WORKSPACES: "1", ENGINE_URL: "http://engine.test", ENGINE_READER_TOKEN: "reader", ENGINE_ADMIN_TOKEN: "admin", BUILDER_API_KEY: "", SESSION_SECRET: "a-session-secret-for-the-workspace-tests" })) vi.stubEnv(name, value);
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
  it("keeps what everyone had before there were workspaces in their own, whoever runs it included", async () => {
    await operators().claim(sam);
    engine.allocations.set("usr_sam", 40);
    for (const { userId } of [sam, jo]) await instanceMedia.keepMade({ userId, workspaceId: null }, { generationId: `gen_${userId}`, kind: "image", app: "text-to-image", prompt: "From before", aspect: "1:1", bytes: new Uint8Array([1]), contentType: "image/png" });
    const before = { visibility: "private" as const, name: "Wren", tagline: "", description: "Rides the last tram.", greeting: "Where to?", mature: false };
    vi.stubEnv("WORKSPACES", "");
    const was = await apiFor({ id: "usr_sam", name: sam.name });
    await was.createCharacter(before);
    const key = (await was.createApiKey("My script")).data;
    vi.stubEnv("WORKSPACES", "1");

    await openTeamFirst();
    const [team] = await companyWorkspaces();
    // Its account is open, with nothing in it.
    expect(engine.allocations.get(team!.id)).toBe(0);
    expect(team).toMatchObject({ name: "My team", owner_id: "usr_sam", paid_by: "instance" });
    for (const person of [sam, jo]) {
      expect(await workspaceOf(person)).toBe(person.userId);
      expect((await (await apiFor({ id: person.userId, name: person.name })).listMedia()).data).toHaveLength(1);
    }
    const now = await apiFor({ id: "usr_sam", name: sam.name }, "offered", null, false, "lpk_usr_sam");
    engine.keys.set("lpk_usr_sam", "usr_sam");
    expect((await now.listCharacters({ scope: "mine" })).data).toHaveLength(1);
    expect((await now.listApiKeys()).data.map(({ id }) => id)).toEqual([key.id]);
    expect((await authenticate(new NextRequest("http://instance.test/api/v1/balance", { headers: { authorization: `Bearer ${key.secret}` } })))?.sender).toMatchObject({ workspaceId: "usr_sam" });
    // Sales are what everyone else's accounts came to.
    expect(await teamAccounts()).toEqual(["usr_sam", team!.id]);
    // $40 at the network's price, in what it pays for here.
    expect((await now.getCreditBalance()).data.allowance.available).toBe("52");
    // The team's has nothing of theirs, and nothing was moved there.
    const inTeam = await apiFor({ id: "usr_sam", name: sam.name }, "offered", team!.id);
    expect([(await inTeam.listMedia()).data, (await inTeam.listCharacters({ scope: "mine" })).data, (await inTeam.listApiKeys()).data]).toEqual([[], [], []]);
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

  it("opens a workspace's account before adding money to it, where that failed when it was made", async () => {
    await workspaceOf(jo);
    const { id } = await keptWorkspaces().create({ name: "Studio", ownerId: "usr_jo" });
    expect(engine.allocations.has(id)).toBe(false);
    await (await paymentProvider()).budgets.topUpAllocation(id, { amount: "10", currency: "USD" }, crypto.randomUUID());
    expect([...engine.keys.values()]).toContain(id);
    expect(engine.allocations.get(id)).toBe(10);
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

  /** Jo's workspace, with Sam in it as an admin. */
  async function studioOfTwo() {
    await workspaceOf(jo);
    await workspaceOf(sam);
    const studio = await keptWorkspaces().create({ name: "Studio", ownerId: "usr_jo" });
    await keptWorkspaces().acceptInvitation((await keptWorkspaces().invite(studio.id, { email: null, role: "admin", invitedBy: "usr_jo" })).token, "usr_sam");
    return { id: studio.id, joIn: await apiFor({ id: "usr_jo", name: "Jo Rivera" }, "offered", studio.id), samIn: await apiFor({ id: "usr_sam", name: "Sam Whitfield" }, "offered", studio.id) };
  }
  const wren = { name: "Wren", tagline: "", description: "Rides the last tram.", greeting: "Where to?", visibility: "private" as const, mature: false };
  const asked = (token: string) => new NextRequest("http://instance.test/api/v1/balance", { headers: { authorization: `Bearer ${token}` } });

  it("keeps what someone makes to themselves until they share it, and only they can", async () => {
    const { id, joIn, samIn } = await studioOfTwo();
    const file = await instanceMedia.keepMade({ userId: "usr_jo", workspaceId: id }, { generationId: "gen_1", kind: "image", app: "text-to-image", prompt: "A tram at night", aspect: "1:1", bytes: new Uint8Array([1]), contentType: "image/png" });
    const made = (await joIn.createCharacter(wren)).data;
    const sees = async () => [(await samIn.listMedia()).data.length, (await samIn.listCharacters()).data.length];
    expect(await sees()).toEqual([0, 0]);
    expect((await samIn.shareMedia(file.id, true)).data).toBeNull();

    expect(await joIn.shareMedia(file.id, true)).toMatchObject({ source: "live", data: { mine: true, shared: true } });
    expect((await joIn.updateCharacter(made.slug, { shared: true })).data).toMatchObject({ mine: true, shared: true });
    expect(await sees()).toEqual([1, 1]);
    expect((await samIn.listMedia()).data[0]).toMatchObject({ mine: false, shared: true, made_by: "Jo Rivera" });
    expect((await samIn.updateCharacter(made.slug, { name: "Mine" })).data).toBeNull();
    expect((await samIn.deleteMedia(file.id)).data).toBe(false);
    // It is the workspace's, and not in Jo's own or Sam's.
    for (const person of [{ id: "usr_jo", name: "Jo" }, { id: "usr_sam", name: "Sam" }]) {
      const own = await apiFor(person, "offered", person.id);
      expect([(await own.listMedia()).data, (await own.listCharacters()).data]).toEqual([[], []]);
    }

    await joIn.shareMedia(file.id, false);
    await joIn.updateCharacter(made.slug, { shared: false });
    expect(await sees()).toEqual([0, 0]);
  });

  it("leaves what someone shared when their account goes, and nothing else of theirs", async () => {
    const { id, joIn, samIn } = await studioOfTwo();
    const keep = (generationId: string, workspaceId: string) => instanceMedia.keepMade({ userId: "usr_sam", workspaceId }, { generationId, kind: "image", app: "text-to-image", prompt: generationId, aspect: "1:1", bytes: new Uint8Array([1]), contentType: "image/png" });
    const [shared, unshared, own] = [await keep("gen_a", id), await keep("gen_b", id), await keep("gen_c", "usr_sam")];
    await samIn.shareMedia(shared.id, true);
    await samIn.deleteAccount();
    expect((await joIn.listMedia()).data.map((item) => item.id)).toEqual([shared.id]);
    expect([await instanceMedia.find(unshared.id), await instanceMedia.find(own.id)]).toEqual([null, null]);
  });

  it("gives a workspace keys with nobody behind them, which spend from it and go with it", async () => {
    const { id, joIn, samIn } = await studioOfTwo();
    const made = (await samIn.createApiKey("Render queue")).data;
    expect(made.created_by).toBe("Sam Whitfield");
    // Everyone who manages it has it. It is on nobody's own list.
    expect((await joIn.listApiKeys()).data.map((key) => key.id)).toEqual([made.id]);
    expect((await (await apiFor({ id: "usr_sam", name: "Sam" }, "offered", "usr_sam")).listApiKeys()).data).toEqual([]);

    engine.sentWith.length = 0;
    const caller = await authenticate(asked(made.secret));
    expect(caller?.sender).toMatchObject({ workspaceId: id });
    // This engine has no jobs to list. Whose key it was asked with is what counts.
    await caller!.client.listJobs().catch(() => null);
    expect(new Set(engine.sentWith)).toEqual(new Set([`lpk_${id}`]));
    await expect(caller!.client.shareMedia("med_any", true)).rejects.toThrow("Only the person who made something");
    await expect(caller!.client.createApiKey("Another")).rejects.toThrow();

    // Whoever made it can leave and it works on. It goes when the workspace does.
    await keptWorkspaces().removeMember(id, "usr_sam");
    expect(await authenticate(asked(made.secret))).not.toBeNull();
    await joIn.deleteAccount();
    expect(await authenticate(asked(made.secret))).toBeNull();
  });

  it("stops someone's key for the team's workspace once they have left it, and never spends elsewhere", async () => {
    // Opened by itself once for each server, which an earlier test has used up.
    await keptWorkspaces().openTeam({ id: "usr_sam", name: sam.name, email: sam.email });
    const team = (await companyWorkspaces())[0]!.id;
    await workspaceOf(jo);
    await keptWorkspaces().acceptInvitation((await keptWorkspaces().invite(team, { email: null, role: "admin", invitedBy: "usr_sam" })).token, "usr_jo");
    const inTeam = await apiFor({ id: "usr_jo", name: "Jo Rivera" }, "offered", team);
    const forTeam = (await inTeam.createApiKey("Captions")).data;
    const forSelf = (await (await apiFor({ id: "usr_jo", name: "Jo Rivera" }, "offered", "usr_jo")).createApiKey("My script")).data;
    expect((await inTeam.listApiKeys()).data.map((key) => key.id)).toEqual([forTeam.id]);
    expect((await (await apiFor({ id: "usr_sam", name: "Sam" }, "offered", team)).listApiKeys()).data).toEqual([]);
    expect((await authenticate(asked(forTeam.secret)))?.sender).toMatchObject({ id: "usr_jo", workspaceId: team });
    expect((await authenticate(asked(forSelf.secret)))?.sender).toMatchObject({ id: "usr_jo", workspaceId: "usr_jo" });
    await keptWorkspaces().removeMember(team, "usr_jo");
    await expect(authenticate(asked(forTeam.secret))).rejects.toMatchObject({ status: 403, code: "workspace_left" });
    expect(await authenticate(asked(forSelf.secret))).not.toBeNull();
  });
});
