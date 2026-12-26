import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { schema } from "@livepeer/db";
import { PERMISSIONS, PERMISSION_KINDS, permissionsWith } from "@livepeer/api-client/proposals";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { GET as apiGet, POST as apiPost } from "../../app/api/v1/[...path]/route";
import { POST as mcpPost } from "../../app/api/mcp/route";
import { emptyDatabase, everythingKept, testDatabase, useTestDatabase } from "../data/testing";
import { operatorAudit } from "../operator-devices";
import { OPERATIONS } from "../public-api/operations";
import { MAX_TEAM_AGENTS, TEAM_AGENT_TOKEN_PREFIX, teamAgents } from "./index";
import { teamAgentInstructions } from "./instructions";
import { TEAM_AGENT_CHANGES, TEAM_AGENT_POSTS, TEAM_AGENT_READS, openToTeamAgents } from "./reads";

const dir = mkdtempSync(path.join(tmpdir(), "livepeer-team-agents-"));
const config = path.join(dir, "instance.json");
writeFileSync(config, JSON.stringify({ name: "Harbour Films", surfaces: { app: true, console: true, api: true, mcp: true } }));
vi.stubEnv("INSTANCE_CONFIG", config);
vi.stubEnv("MOCK_ONLY", "1");

useTestDatabase();
beforeEach(emptyDatabase);
afterEach(() => vi.useRealTimers());
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const DAY_MS = 24 * 60 * 60_000;
const priya = { userId: "usr_priya", name: "Priya Raman" };
const add = (name = "Night watch") => teamAgents().add(priya, name, 90);

/** One that only watches, and one an owner let cancel stuck jobs. */
const WATCHING = { permissions: permissionsWith([]) };
const CANCELLING = { permissions: permissionsWith([{ kind: "jobs", mode: "own", per_day: 5 }]) };
/** One with everything an owner can give, which is the longest its instructions get. */
const TRUSTED = { permissions: permissionsWith(PERMISSION_KINDS.map((kind) => ({ kind, mode: "own", per_day: PERMISSIONS[kind].limits.at(-1) ?? null }))) };

const request = (url: string, key: string, body?: unknown) => new NextRequest(`http://localhost:3100${url}`, { method: body === undefined ? "GET" : "POST", headers: { authorization: `Bearer ${key}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const rest = async (key: string, url: string, body?: unknown) => {
  const context = { params: Promise.resolve({ path: (url.split("?")[0] as string).split("/") }) };
  const response = await (body === undefined ? apiGet : apiPost)(request(`/api/v1/${url}`, key, body), context);
  return { status: response.status, body: await response.json() };
};
const mcp = async (key: string, method: string, params?: unknown) => {
  const response = await mcpPost(request("/api/mcp", key, { jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) }));
  return { status: response.status, body: await response.json() };
};

describe("an agent's key", () => {
  it("is shown once and kept only as a hash", async () => {
    const { key, ...agent } = await add("  Night\u0000 watch ");
    expect(key.startsWith(TEAM_AGENT_TOKEN_PREFIX)).toBe(true);
    expect(agent).toMatchObject({ name: "Night watch", status: "active", last_used_at: null, last_refused: null });
    expect(await teamAgents().list()).toEqual([agent]);
    expect(await everythingKept()).not.toContain(key.slice(TEAM_AGENT_TOKEN_PREFIX.length));
  });

  it("stops at once when it is paused, replaced or removed", async () => {
    const { id, key } = await add();
    expect((await rest(key, "operator/health")).status).toBe(200);
    expect((await teamAgents().list())[0]?.last_used_at).not.toBeNull();

    await teamAgents().setPaused(priya, id, true);
    expect(await rest(key, "operator/health")).toMatchObject({ status: 403, body: { error: { code: "agent_paused" } } });
    expect(await mcp(key, "tools/list")).toMatchObject({ status: 403, body: { error: { data: { code: "agent_paused" } } } });
    await teamAgents().setPaused(priya, id, false);
    expect((await rest(key, "operator/health")).status).toBe(200);

    const replaced = await teamAgents().replaceKey(priya, id, 90);
    expect((await rest(key, "operator/health")).status).toBe(401);
    expect((await rest(replaced?.key as string, "operator/health")).status).toBe(200);

    expect(await teamAgents().remove(priya, id)).toBe(true);
    expect((await rest(replaced?.key as string, "operator/health")).status).toBe(401);
    expect(await teamAgents().remove(priya, id)).toBe(false);
    expect(await teamAgents().replaceKey(priya, id, 90)).toBeNull();
    expect(await teamAgents().setPaused(priya, id, true)).toBeNull();
  });

  it("stops when its time is up, says so, and works again with a new one", async () => {
    const { id, key, key_expires_at } = await teamAgents().add(priya, "Night watch", 30);
    expect(Date.parse(key_expires_at as string) - Date.now()).toBeGreaterThan(29.9 * DAY_MS);
    vi.setSystemTime(Date.parse(key_expires_at as string) - 1);
    expect((await rest(key, "operator/health")).status).toBe(200);
    vi.setSystemTime(Date.parse(key_expires_at as string));
    expect(await rest(key, "operator/health")).toMatchObject({ status: 401, body: { error: { code: "agent_key_expired" } } });
    expect(await mcp(key, "tools/list")).toMatchObject({ status: 401, body: { error: { data: { code: "agent_key_expired" } } } });
    expect((await teamAgents().list())[0]?.status).toBe("expired");
    const replaced = await teamAgents().replaceKey(priya, id, 365);
    expect(replaced?.status).toBe("active");
    expect((await rest(replaced?.key as string, "operator/health")).status).toBe(200);
  });

  it("goes on working when it was given out before keys ended", async () => {
    const { key } = await add();
    await testDatabase().update(schema.teamAgents).set({ expiresAt: null });
    vi.setSystemTime(Date.now() + 1000 * DAY_MS);
    expect((await rest(key, "operator/health")).status).toBe(200);
    expect((await teamAgents().list())[0]).toMatchObject({ status: "active", key_expires_at: null });
  });

  it("is refused past its requests a minute", async () => {
    const { key } = await add();
    let last = 200;
    // The count starts again with each minute of the clock, so the clock stands still.
    vi.useFakeTimers({ now: Date.parse("2026-12-04T09:00:10Z"), toFake: ["Date"] });
    try {
      for (let count = 0; count <= 120; count += 1) last = (await mcp(key, "ping")).status;
    } finally {
      vi.useRealTimers();
    }
    expect(last).toBe(429);
  });

  it("needs a name, and a team has only so many", async () => {
    await expect(add(" ")).rejects.toThrow("name");
    await expect(add("x".repeat(41))).rejects.toThrow("name");
    for (let count = 0; count < MAX_TEAM_AGENTS; count += 1) await add(`Agent ${count}`);
    await expect(add()).rejects.toThrow("Remove one first");
  });

  it("leaves a record of who added, paused, rekeyed and removed it, and never the key", async () => {
    const { id, key } = await add();
    await teamAgents().setPaused(priya, id, true);
    await teamAgents().replaceKey(priya, id, 30);
    await teamAgents().remove(priya, id);
    const entries = await operatorAudit().list(10, { only: "changes" });
    expect(entries.map(({ operation, detail }) => [operation, detail])).toEqual([
      ["operator_remove_team_agent", "Night watch"],
      ["operator_replace_team_agent_key", "Night watch: key for 30 days"],
      ["operator_set_team_agent_status", "Night watch: paused"],
      ["operator_add_team_agent", "Night watch: key for 90 days"],
    ]);
    expect(entries.every((entry) => entry.target === id && entry.user_name === "Priya Raman")).toBe(true);
    expect(JSON.stringify(entries)).not.toContain(key);
  });
});

describe("what an agent on the team may do", () => {
  it("is to post what it found, say which job it has, and otherwise only to look, at operations that are there", () => {
    expect(Object.keys(TEAM_AGENT_POSTS)).toEqual(["operator_post_finding", "operator_claim_job", "operator_release_job"]);
    for (const name of Object.keys(TEAM_AGENT_READS)) {
      const operation = OPERATIONS.find((entry) => entry.name === name);
      expect(operation, name).toMatchObject({ method: "GET", operator: true });
      expect(operation?.needs, name).toBeUndefined();
    }
  });

  it("refuses every other operation, and the team page can say which was asked for last", async () => {
    const { key } = await add();
    for (const operation of OPERATIONS.filter(({ name, mcp }) => mcp !== false && !openToTeamAgents(name, WATCHING))) {
      // Its key is asked for more than a minute allows, so each has a minute of its own.
      vi.setSystemTime(Date.now() + 60_000);
      const required = (operation.input.required ?? []) as string[];
      const answer = await mcp(key, "tools/call", { name: operation.name, arguments: Object.fromEntries(required.map((field) => [field, "x"])) });
      const code = answer.body.result?.structuredContent?.error?.code;
      // A few are refused a step earlier, because of how this instance is run.
      expect(["not_for_agents", "selling_off", "missing_input", "invalid_input"], `${operation.name}: ${JSON.stringify(answer.body).slice(0, 200)}`).toContain(code);
    }
    vi.useRealTimers();
    await rest(key, "operator/users");
    expect((await teamAgents().list())[0]?.last_refused?.operation).toBe("operator_list_users");
    expect(await operatorAudit().list(10, { only: "changes" })).toHaveLength(1);
  });

  it("offers it only those tools, and tells it how to look after the instance", async () => {
    const { key } = await add();
    const tools = (await mcp(key, "tools/list")).body.result.tools as Array<{ name: string }>;
    expect(tools.map(({ name }) => name).sort()).toEqual([...Object.keys(TEAM_AGENT_READS), ...Object.keys(TEAM_AGENT_POSTS)].sort());
    const { instructions } = (await mcp(key, "initialize")).body.result as { instructions: string };
    expect(instructions).toBe(teamAgentInstructions("Harbour Films", WATCHING.permissions));
    for (const agent of [WATCHING, TRUSTED]) {
      const told = teamAgentInstructions("Harbour Films", agent.permissions);
      expect(told.length).toBeLessThan(2000);
      for (const [name] of told.matchAll(/operator_\w+/g)) expect(openToTeamAgents(name, agent), name).toBe(true);
    }
  });

  it("answers every one of them", async () => {
    const { key } = await add();
    for (const name of Object.keys(TEAM_AGENT_READS)) {
      const answer = await mcp(key, "tools/call", { name, arguments: {} });
      expect(answer.body.result.isError, name).toBeUndefined();
      expect(answer.body.result.structuredContent, name).toBeTruthy();
    }
  });
});

describe("an agent let cancel stuck jobs", () => {
  it("has the one tool more, from when an owner lets it until they stop it", async () => {
    const { id, key } = await add();
    await teamAgents().setPermissions(priya, id, CANCELLING.permissions);
    const tools = async () => ((await mcp(key, "tools/list")).body.result.tools as Array<{ name: string }>).map(({ name }) => name);
    expect(Object.keys(TEAM_AGENT_CHANGES).every((name) => openToTeamAgents(name, CANCELLING))).toBe(true);
    expect(await tools()).toContain("operator_cancel_job");
    expect((await mcp(key, "initialize")).body.result.instructions).toBe(teamAgentInstructions("Harbour Films", CANCELLING.permissions));
    expect(await teamAgents().setPermissions(priya, id, [{ kind: "jobs", mode: "never", per_day: null }])).toMatchObject({ permissions: permissionsWith([{ kind: "jobs", mode: "never", per_day: null }]) });
    expect(await tools()).not.toContain("operator_cancel_job");
    expect(await rest(key, "operator/jobs/job_1/cancel", {})).toMatchObject({ status: 403, body: { error: { code: "not_for_agents" } } });
    expect(await teamAgents().setPermissions(priya, "tag_nobody", CANCELLING.permissions)).toBeNull();
    expect((await operatorAudit().list(10, { only: "changes" })).map(({ detail }) => detail)).toEqual(["Night watch: cancel stuck jobs: never", "Night watch: cancel stuck jobs: on its own, 5 a day", "Night watch: key for 90 days"]);
  });

  it("is refused a job that hasn't waited long, and nothing is recorded", async () => {
    const { id, key } = await add();
    await teamAgents().setPermissions(priya, id, CANCELLING.permissions);
    const [job] = (await rest(key, "operator/jobs?status=queued")).body as Array<{ id: string }>;
    expect(await rest(key, `operator/jobs/${job?.id}/cancel`, {})).toMatchObject({ status: 409, body: { error: { code: "job_not_stuck" } } });
    expect((await rest(key, "operator/jobs/job_nowhere/cancel", {})).status).toBe(404);
    expect(await operatorAudit().list(10, { only: "changes" })).toHaveLength(2);
  });
});

describe("what an agent on the team is shown", () => {
  it("is no report, no role and nobody's name in the status", async () => {
    const { key } = await add();
    const { body } = await rest(key, "operator/status");
    expect(Object.keys(body).sort()).toEqual(["attention", "checked_at", "service", "today"]);
    expect(body.attention.map(({ kind }: { kind: string }) => kind)).not.toContain("reports_waiting");
  });

  it("is a job without its answer, its caller's reference or the runner's own words", () => {
    const failed = {
      id: "job_1", actor_id: "usr_1", tenant_id: "t", operation_ref: "for-dana@example.test", mode: "async", app: "text-to-video", capability: null, model: null, state: "failed", category: "execution", recovery: "retry",
      attempts: [{ job_id: "job_1", number: 1, runner_url: "https://r.test", orchestrator_url: "https://o.test", allocation_id: "alc_1", payment_sent: true, outcome: "failed", status_code: 400, started_at: "a", ended_at: null, timings: null }],
      failure: { kind: "runner_rejected", message: "HTTP 400 ".repeat(100), status_code: 400, body: "bad prompt: Dana's birthday", payment_sent: true, reason: null }, result: { storage: "stored", expires_at: null }, created_at: "a", started_at: null, completed_at: null,
    };
    const [shown] = TEAM_AGENT_READS.operator_list_jobs?.show([failed]) as Array<{ actor_id: string; failure: { message: string } }>;
    expect(JSON.stringify(shown)).not.toMatch(/dana/i);
    expect(shown).not.toHaveProperty("result");
    expect(shown?.actor_id).toBe("usr_1");
    expect(shown?.failure.message.length).toBeLessThanOrEqual(300);
  });

  it("is changes alone, and their words only where they can't be about a person", async () => {
    const { key } = await add("Dana's agent");
    const by = { ...priya, deviceId: "opd_1", deviceName: "Priya's iPhone" };
    await operatorAudit().write("change", by, { operation: "updateCapability", target: "text-to-video", detail: "Switched off." });
    await operatorAudit().write("change", by, { operation: "createSharedApiKey", target: "Dana's shop", detail: "failed: no" });
    await operatorAudit().write("unlock", by);
    const { body } = await rest(key, "operator/audit?only=phones");
    expect(body).toMatchObject([
      { operation: "createSharedApiKey", target: null, detail: null, failed: true },
      { operation: "updateCapability", target: "text-to-video", detail: "Switched off.", failed: false, user_id: "usr_priya" },
      { operation: "operator_add_team_agent", target: null, detail: null },
    ]);
    expect(JSON.stringify(body)).not.toMatch(/dana|priya'?s|raman/i);
  });
});

describe("an agent taking a job", () => {
  it("keeps other agents off it, is seen by the team, and is refused for a job that isn't there", async () => {
    const [night, day] = [await add(), await add("Day watch")];
    const [job] = (await rest(night.key, "operator/jobs?status=failed")).body as Array<{ id: string }>;
    const url = `operator/job-claims/${job?.id}`;
    expect(await rest(night.key, url, {})).toMatchObject({ status: 200, body: { job_id: job?.id, agent: "Night watch" } });
    expect(await rest(day.key, url, {})).toMatchObject({ status: 409, body: { error: { code: "job_held" } } });
    expect((await rest(day.key, "operator/job-claims")).body).toMatchObject([{ job_id: job?.id, agent: "Night watch" }]);
    expect((await rest(night.key, "operator/job-claims/job_nowhere", {})).status).toBe(404);
    expect((await mcp(night.key, "tools/call", { name: "operator_release_job", arguments: { id: job?.id } })).body.result.structuredContent).toMatchObject({ released: true });
    expect((await rest(day.key, url, {})).status).toBe(200);
    // Taking a job changes nothing about it, so only the two agents' adding is on the record.
    expect(await operatorAudit().list(10, { only: "changes" })).toHaveLength(2);
  });
});
