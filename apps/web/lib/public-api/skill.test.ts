import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import type { Generation, GenerationRefused, InputRefused } from "@livepeer/api-client";
import { NextRequest } from "next/server";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { GET } from "../../app/skill.md/route";
import { useTestDatabase } from "../data/testing";
import { OPERATIONS } from "./operations";

/** The skill as an agent fetches it: signed out, from the route itself. */
const dir = mkdtempSync(path.join(tmpdir(), "livepeer-skill-"));
let count = 0;

useTestDatabase();

async function served(config: object) {
  const file = path.join(dir, `instance-${count++}.json`);
  writeFileSync(file, JSON.stringify({ name: "Harbour Films", ...config }));
  vi.stubEnv("INSTANCE_CONFIG", file);
  vi.stubEnv("MOCK_ONLY", "1");
  const response = await GET(new NextRequest("http://localhost:3100/skill.md", { headers: { host: "localhost:3100" } }));
  return { status: response.status, type: response.headers.get("content-type"), body: await response.text() };
}
const on = { surfaces: { app: true, console: true, api: true, mcp: true } };

afterEach(() => vi.unstubAllEnvs());
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("/skill.md", () => {
  it("is markdown in the instance's own name and address", async () => {
    const { status, type, body } = await served(on);
    expect(status).toBe(200);
    expect(type).toBe("text/markdown; charset=utf-8");
    expect(body).toContain("# Make video with Harbour Films");
    expect(body).toContain("http://localhost:3100/api/mcp");
    expect((await served({ ...on, domain: "films.example.com" })).body).toContain("https://films.example.com/api/mcp");
  });

  it("isn't there with the MCP server off", async () => {
    const { status, body } = await served({ surfaces: { ...on.surfaces, mcp: false } });
    expect(status).toBe(404);
    expect(body).not.toContain("Harbour");
  });

  it("holds none of the instance's secrets", async () => {
    const secrets = { SESSION_SECRET: "sentinel-session", ENGINE_ADMIN_TOKEN: "sentinel-admin", ENGINE_READER_TOKEN: "sentinel-reader", BUILDER_API_KEY: "lpk_sentinel", ENGINE_URL: "http://sentinel-engine" };
    for (const [name, value] of Object.entries(secrets)) vi.stubEnv(name, value);
    expect((await served(on)).body).not.toContain("sentinel");
  });

  it("names only tools that exist", async () => {
    const { body } = await served(on);
    const tools = new Set(OPERATIONS.map(({ name }) => name));
    const named = [...body.matchAll(/`((?:list|get|create|cancel|quote|search)_[a-z_]+)`/g)].map(([, name]) => name!);
    expect(named.length).toBeGreaterThan(5);
    expect(named.filter((name) => !tools.has(name))).toEqual([]);
  });

  it("says what to do about every way a generation is refused or fails", async () => {
    // Typed, so a new code doesn't compile until it is here, and then has to be in the skill.
    const refused: Record<GenerationRefused["code"] | InputRefused["code"], true> = {
      insufficient_credits: true, account_paused: true, too_many_in_progress: true, busy: true, already_started: true, not_yours: true, operation_ref_conflict: true,
      input_required: true, input_not_allowed: true, input_wrong_kind: true, input_not_found: true, input_unsuitable: true,
    };
    const failed: Record<NonNullable<Generation["failure"]>["code"], true> = {
      failed: true, no_capacity: true, not_available: true, result_lost: true, result_too_large: true, outcome_unknown: true, insufficient_credits: true, account_paused: true, cancelled: true,
    };
    const [refusals, failures] = (await served(on)).body.split("## When something is refused")[1]!.split("| Failure |");
    for (const code of [...Object.keys(refused), "account_suspended", "rate_limited", "not_offered", "not_available", "missing_input", "account_required", "engine_error", "agent_limit_reached", "agent_limit_unpriced", "key_limit_reached", "key_limit_unpriced", "key_model_refused", "key_expired"]) expect(refusals).toContain(`\`${code}\``);
    for (const code of Object.keys(failed)) expect(failures).toContain(`\`${code}\``);
  });
});
