import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { GET, POST } from "../../app/api/v1/[...path]/route";
import { emptyDatabase, useTestDatabase } from "../data/testing";
import { operatorAudit } from "../operator-devices";
import { DETAIL_MAX, FINDINGS_PER_DAY, MAX_OPEN_FINDINGS, TITLE_MAX, agentFindings } from "./findings";
import { teamAgents } from "./index";

const TOKEN = "instance-token-for-tests-0123456789";
const dir = mkdtempSync(path.join(tmpdir(), "livepeer-findings-"));
const config = path.join(dir, "instance.json");
writeFileSync(config, JSON.stringify({ name: "Harbour Films", surfaces: { app: true, console: true, api: true, mcp: true } }));
vi.stubEnv("INSTANCE_CONFIG", config);
vi.stubEnv("MOCK_ONLY", "1");
vi.stubEnv("OPERATOR_API_TOKEN", TOKEN);

useTestDatabase();
beforeEach(emptyDatabase);
afterEach(() => vi.useRealTimers());
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const priya = { userId: "usr_priya", name: "Priya Raman" };
const detail = "Since 14:10. All eight ran at https://gpu-7.example:8935.\nI would block it.";

const call = async (key: string, url: string, body?: unknown) => {
  const request = new NextRequest(`http://localhost:3100/api/v1/operator/${url}`, { method: body === undefined ? "GET" : "POST", headers: { authorization: `Bearer ${key}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const response = await (body === undefined ? GET : POST)(request, { params: Promise.resolve({ path: ["operator", ...(url.split("?")[0] as string).split("/")] }) });
  return { status: response.status, body: await response.json() };
};
const post = (key: string, title: string, words = detail) => call(key, "findings", { title, detail: words });

describe("what an agent on the team found", () => {
  it("is posted under its name, read by the team, and closed by a person", async () => {
    const { key } = await teamAgents().add(priya, "Night watch", 90, 0);
    const posted = await post(key, "  Eight jobs\nfailed\u202e at one GPU operator ");
    expect(posted).toMatchObject({ status: 200, body: { agent: "Night watch", title: "Eight jobs failed at one GPU operator", detail, closed_at: null } });
    const { id } = posted.body;
    expect((await call(key, "findings?status=open")).body).toHaveLength(1);
    expect(await call(key, `findings/${id}/close`, {})).toMatchObject({ status: 403, body: { error: { code: "not_for_agents" } } });

    expect(await call(TOKEN, `findings/${id}/close`, {})).toMatchObject({ status: 200, body: { closed_at: expect.any(String) } });
    expect((await call(TOKEN, "findings?status=open")).body).toEqual([]);
    expect((await call(key, "findings")).body[0]).not.toHaveProperty("closed_by");
    expect((await operatorAudit().list(10, { only: "changes" }))[0]).toMatchObject({ operation: "operator_close_finding", target: id, detail: "Night watch: Eight jobs failed at one GPU operator" });
    expect((await call(TOKEN, "findings/fnd_none/close", {})).status).toBe(404);
  });

  it("stays after the agent is removed", async () => {
    const { id, key } = await teamAgents().add(priya, "Night watch", 90, 0);
    await post(key, "Costs stopped syncing");
    await teamAgents().remove(priya, id);
    expect(await agentFindings().list("open")).toMatchObject([{ agent: "Night watch" }]);
    expect(await agentFindings().post(id, { title: "Another", detail })).toBeNull();
  });

  it("is only an agent's to post", async () => {
    expect(await post(TOKEN, "Costs stopped syncing")).toMatchObject({ status: 403, body: { error: { code: "team_agent_required" } } });
  });

  it("is refused while the same one is open, whichever agent posted it", async () => {
    const [first, second] = [await teamAgents().add(priya, "Night watch", 90, 0), await teamAgents().add(priya, "Day watch", 90, 0)];
    const { id } = (await post(first.key, "Costs stopped syncing")).body;
    expect(await post(second.key, "costs stopped  syncing")).toMatchObject({ status: 409, body: { error: { code: "already_reported" } } });
    await agentFindings().close(priya, id);
    const both = await Promise.all([first, second].map(({ key }) => post(key, "Costs stopped syncing")));
    expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
  });

  it("has a title that no mail program makes a link of, and words of a fair length", async () => {
    const { key } = await teamAgents().add(priya, "Night watch", 90, 0);
    for (const title of ["", "x".repeat(TITLE_MAX + 1), "Sign in at https://bad", "Go to refunds.example now", "Write to help@pay.example"]) expect((await post(key, title)).status, title).toBe(400);
    for (const words of ["", "x".repeat(DETAIL_MAX + 1)]) expect((await post(key, "Costs stopped syncing", words)).status).toBe(400);
    expect((await post(key, "wan-2.5 has no runners. Jobs wait 14.2 minutes.")).status).toBe(200);
  });

  it("is limited in a day, even when several are posted at once, and in how many are open", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { id, key } = await teamAgents().add(priya, "Night watch", 90, 0);
    const answers = await Promise.all(Array.from({ length: FINDINGS_PER_DAY + 3 }, (_, index) => post(key, `Problem ${index}`)));
    expect(answers.filter(({ status }) => status === 200)).toHaveLength(FINDINGS_PER_DAY);
    expect(answers.filter(({ status, body }) => status === 429 && body.error.code === "finding_limit")).toHaveLength(3);
    for (let count = FINDINGS_PER_DAY; count < MAX_OPEN_FINDINGS; count += 1) {
      if (count % FINDINGS_PER_DAY === 0) vi.setSystemTime(Date.now() + 25 * 3600_000);
      await agentFindings().post(id, { title: `More ${count}`, detail });
    }
    vi.setSystemTime(Date.now() + 25 * 3600_000);
    expect(await post(key, "One more")).toMatchObject({ status: 429, body: { error: { code: "finding_limit", message: expect.stringContaining("close some first") } } });
  });
});
