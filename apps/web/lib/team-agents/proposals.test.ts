import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { operatorCan, type OperatorAction, type OperatorRole } from "@livepeer/api-client";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { GET, POST } from "../../app/api/v1/[...path]/route";
import { emptyDatabase, useTestDatabase } from "../data/testing";
import { buildOperatorClient } from "../operator/client";
import { operatorAudit } from "../operator-devices";
import { operators } from "../operators";
import { OPERATIONS, type Context, type Operation } from "../public-api/operations";
import { PROPOSAL_WAITS_MS, agentFindings } from "./findings";
import { teamAgents } from "./index";

const TOKEN = "instance-token-for-tests-0123456789";
const dir = mkdtempSync(path.join(tmpdir(), "livepeer-proposals-"));
const config = path.join(dir, "instance.json");
writeFileSync(config, JSON.stringify({ name: "Harbour Films", surfaces: { app: true, console: true, api: true, mcp: true } }));
vi.stubEnv("INSTANCE_CONFIG", config);
vi.stubEnv("MOCK_ONLY", "1");
vi.stubEnv("OPERATOR_API_TOKEN", TOKEN);

useTestDatabase();
beforeEach(emptyDatabase);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const priya = { userId: "usr_priya", name: "Priya Raman" };
const MODEL = "text-to-image";

const call = async (key: string, url: string, body?: unknown) => {
  const request = new NextRequest(`http://localhost:3100/api/v1/operator/${url}`, { method: body === undefined ? "GET" : "POST", headers: { authorization: `Bearer ${key}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const response = await (body === undefined ? GET : POST)(request, { params: Promise.resolve({ path: ["operator", ...(url.split("?")[0] as string).split("/")] }) });
  return { status: response.status, body: await response.json() };
};
let posted = 0;
const propose = (key: string, change: string, target: string, amount?: number) => call(key, "findings", { title: `Something is wrong ${(posted += 1)}`, detail: "Fourteen of the last twenty failed.", change, target, amount });
const nightWatch = async () => (await teamAgents().add(priya, "Night watch", 90)).key;
const offered = async (app: string) => (await (await buildOperatorClient()).getCapabilitySetting(app)).data.enabled;
const someone = async () => {
  const team = (await operators().operators()).map(({ user_id }) => user_id);
  return (await (await buildOperatorClient()).listActors()).data.find(({ actor_id, allocation }) => allocation?.status === "active" && !team.includes(actor_id))?.actor_id as string;
};

describe("a change an agent on the team proposes", () => {
  it("is made only once a person approves it, and once", async () => {
    const key = await nightWatch();
    const { status, body } = await propose(key, "switch_model_off", MODEL);
    expect([status, body.proposal]).toEqual([200, { change: "switch_model_off", target: MODEL, amount: null, decision: null }]);
    expect(await offered(MODEL)).toBe(true);
    expect(await call(key, `findings/${body.id}/approve`, {})).toMatchObject({ status: 403, body: { error: { code: "not_for_agents" } } });
    expect(await offered(MODEL)).toBe(true);

    const answers = await Promise.all([call(TOKEN, `findings/${body.id}/approve`, {}), call(TOKEN, `findings/${body.id}/approve`, {})]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409]);
    expect(await offered(MODEL)).toBe(false);
    expect((await call(key, "findings")).body[0]).toMatchObject({ closed_at: expect.any(String), proposal: { decision: "approved" } });
    expect((await operatorAudit().list(10, { only: "changes" }))[0]).toMatchObject({ operation: "operator_approve_proposal", target: MODEL, detail: "Night watch: approved to switch off a model" });
    await (await buildOperatorClient()).updateCapabilitySetting(MODEL, { enabled: true });
  });

  it("is approved only by someone who may make the change themselves", async () => {
    const { body } = await propose(await nightWatch(), "set_markup", MODEL, 1.4);
    const approve = OPERATIONS.find(({ name }) => name === "operator_approve_proposal") as Operation;
    const as = async (role: OperatorRole) => approve.run({ operator: await buildOperatorClient(), findings: agentFindings(), account: null, can: (action: OperatorAction) => operatorCan(role, action) } as unknown as Context, { id: body.id });
    await expect(as("member")).rejects.toMatchObject({ status: 403, code: "role" });
    expect(await agentFindings().list("open")).toHaveLength(1);
    expect(await as("owner")).toMatchObject({ proposal: { decision: "approved" } });
    expect((await (await buildOperatorClient()).getCapabilitySetting(MODEL)).data.markup).toBe(1.4);
  });

  it("asks whoever approves it for the sign-in the change itself would", async () => {
    const approve = OPERATIONS.find(({ name }) => name === "operator_approve_proposal") as Operation;
    const key = await nightWatch();
    const stale = async (id: string) => approve.run({ operator: await buildOperatorClient(), findings: agentFindings(), account: null, can: () => true, signInStale: true } as unknown as Context, { id });
    const markup = await propose(key, "set_markup", MODEL, 1.6);
    await expect(stale(markup.body.id)).rejects.toMatchObject({ status: 403, code: "sign_in_again" });
    const off = await propose(key, "switch_model_off", MODEL);
    expect(await stale(off.body.id)).toMatchObject({ proposal: { decision: "approved" } });
    await (await buildOperatorClient()).updateCapabilitySetting(MODEL, { enabled: true });
  });

  it("is said with names to the team and without them to the agent", async () => {
    const key = await nightWatch();
    const id = await someone();
    expect((await propose(key, "add_credit", id, 20)).body.proposal).toEqual({ change: "add_credit", target: id, amount: 20, decision: null });
    const [seen] = await agentFindings().list("open");
    expect(seen?.proposal?.asks).toMatch(/^add \$20\.00 to /);
    expect(seen?.proposal?.asks).not.toContain(id);
  });

  it("changes nothing once declined, and isn't asked again for a week", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const key = await nightWatch();
    const { body } = await propose(key, "switch_model_off", MODEL);
    expect(await propose(key, "switch_model_off", MODEL)).toMatchObject({ status: 409, body: { error: { code: "already_reported" } } });
    expect(await call(TOKEN, `findings/${body.id}/close`, {})).toMatchObject({ status: 200, body: { proposal: { decision: "declined" } } });
    expect(await offered(MODEL)).toBe(true);
    expect((await call(TOKEN, `findings/${body.id}/approve`, {})).status).toBe(409);
    expect(await propose(key, "switch_model_off", MODEL)).toMatchObject({ status: 409, body: { error: { code: "declined_before" } } });
    vi.setSystemTime(Date.now() + PROPOSAL_WAITS_MS + 1000);
    expect((await propose(key, "switch_model_off", MODEL)).status).toBe(200);
  });

  it("expires when nobody answers, and can't be approved after", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { body } = await propose(await nightWatch(), "switch_model_off", MODEL);
    vi.setSystemTime(Date.now() + PROPOSAL_WAITS_MS + 1000);
    expect(await call(TOKEN, `findings/${body.id}/approve`, {})).toMatchObject({ status: 409, body: { error: { code: "not_approved" } } });
    expect(await offered(MODEL)).toBe(true);
    expect((await agentFindings().list("closed"))[0]?.proposal?.decision).toBe("expired");
  });

  it("waits again when it didn't go through", async () => {
    const { body } = await propose(await nightWatch(), "add_credit", await someone(), 20);
    const client = await buildOperatorClient();
    const failing = { ...client, provider: { ...client.provider, budgets: { ...client.provider.budgets, topUpAllocation: vi.fn().mockRejectedValue(new Error("The engine is down.")) } } };
    expect(await agentFindings().approve(priya, body.id, failing)).toEqual({ ok: false, error: "The engine is down." });
    expect(failing.provider.budgets.topUpAllocation).toHaveBeenCalledWith(expect.any(String), { amount: "20.00", currency: "USD" }, body.id);
    expect(await agentFindings().list("open")).toHaveLength(1);
    expect((await operatorAudit().list(10, { only: "changes" }))[0]?.detail).toMatch(/^failed: /);
    expect((await agentFindings().approve(priya, body.id, client)).ok).toBe(true);
  });

  it("ends when there is nothing left to change", async () => {
    const client = await buildOperatorClient();
    const waiting = (await client.listJobs(200)).data.find(({ state }) => state === "queued");
    const { body } = await propose(await nightWatch(), "cancel_job", waiting?.id as string);
    const started = { ...client, cancelJob: async () => ({ data: { cancelled: false, job: null }, source: "mock" as const }) };
    expect(await agentFindings().approve(priya, body.id, started)).toMatchObject({ ok: false, error: expect.stringContaining("isn't waiting") });
    expect((await agentFindings().list("closed"))[0]).toMatchObject({ closed_by: null, proposal: { decision: "expired" } });
  });

  it("suspends an account with everything that stops with it", async () => {
    const id = await someone();
    const { body } = await propose(await nightWatch(), "suspend_account", id);
    expect((await call(TOKEN, `findings/${body.id}/approve`, {})).status).toBe(200);
    const actor = (await (await buildOperatorClient()).listActors()).data.find(({ actor_id }) => actor_id === id);
    expect(actor?.allocation?.status).toBe("paused");
    await (await buildOperatorClient()).setActorStatus(id, "active");
  });

  it("is about something that is there, would change something, and is one of the few an agent may ask for", async () => {
    const key = await nightWatch();
    const id = await someone();
    for (const [change, target, amount] of [["manage_keys", MODEL], ["switch_model_off", "no-such-model"], ["switch_model_off", ""], ["suspend_account", "usr_nobody"], ["add_credit", id], ["add_credit", id, -5], ["add_credit", id, 5000], ["set_markup", MODEL, 0.5]] as const) {
      expect(await propose(key, change, target, amount), `${change} ${target} ${amount}`).toMatchObject({ status: 400, body: { error: { code: "invalid_proposal" } } });
    }
    for (const [change, target] of [["switch_model_on", MODEL], ["resume_account", id], ["cancel_job", "job_none"]] as const) {
      expect(await propose(key, change, target), change).toMatchObject({ status: 409, body: { error: { code: "nothing_to_change" } } });
    }
    await operators().add({ userId: id, name: "Someone", email: null }, "viewer", priya.userId);
    expect((await propose(key, "suspend_account", id)).body.error?.code).toBe("invalid_proposal");
  });
});
