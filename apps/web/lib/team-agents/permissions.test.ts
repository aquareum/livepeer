import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import type { AgentPermission, OperatorClient } from "@livepeer/api-client";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { emptyDatabase, testDatabase, useTestDatabase } from "../data/testing";
import { buildOperatorClient } from "../operator/client";
import { operatorAudit } from "../operator-devices";
import { operators } from "../operators";
import { agentPermissions } from "../public-api/operations";
import { PROPOSAL_WAITS_MS, agentFindingsOver } from "./findings";
import { teamAgents } from "./index";

const dir = mkdtempSync(path.join(tmpdir(), "livepeer-permissions-"));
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

describe("what an owner lets an agent on the team do", () => {
  let client: OperatorClient;
  let night: string;
  const admin = vi.fn<() => Promise<OperatorClient>>();
  const setModel = vi.fn();
  const topUp = vi.fn();
  const findings = () => agentFindingsOver(testDatabase(), () => Date.now(), admin);
  const choose = (...permissions: AgentPermission[]) => teamAgents().setPermissions(priya, night, permissions);
  let posted = 0;
  const propose = (change: string, target: string, amount?: number) => findings().post(night, { title: `Something is wrong ${(posted += 1)}`, detail: "Fourteen of the last twenty failed." }, { change, target, amount, client });
  const models = async () => [...new Set((await client.listOfferings()).data.map(({ app }) => app))];
  const accounts = async () => {
    const team = (await operators().operators()).map(({ user_id }) => user_id);
    return (await client.listActors()).data.map(({ actor_id }) => actor_id).filter((id) => !team.includes(id));
  };

  beforeEach(async () => {
    client = await buildOperatorClient();
    setModel.mockReset().mockResolvedValue({});
    topUp.mockReset().mockResolvedValue({});
    admin.mockReset().mockResolvedValue({ ...client, updateCapabilitySetting: setModel, provider: { ...client.provider, budgets: { ...client.provider.budgets, topUpAllocation: topUp } } });
    night = (await teamAgents().add(priya, "Night watch", 90)).id;
  });

  it("asks first about everything until an owner chooses", async () => {
    expect((await teamAgents().list())[0]?.permissions.every(({ mode }) => mode === "asks")).toBe(true);
    expect((await propose("switch_model_off", "text-to-image"))?.proposal?.decision).toBeNull();
    expect(admin).not.toHaveBeenCalled();
  });

  it("makes a change itself up to its limit for the day, and asks past it", async () => {
    await choose({ kind: "models", mode: "own", per_day: 1 });
    const [first, second, third] = await models();
    expect(await propose("switch_model_off", first as string)).toMatchObject({ closed_by: null, closed_at: expect.any(String), proposal: { decision: "made", did: expect.stringMatching(/^switched off /) } });
    expect(setModel).toHaveBeenCalledExactlyOnceWith(first, { enabled: false });
    expect((await operatorAudit().list(1, { only: "changes" }))[0]).toMatchObject({ user_id: night, user_name: "Night watch", operation: "agent_change", target: first, detail: "switched off a model" });
    expect((await propose("switch_model_off", second as string))?.proposal?.decision).toBeNull();
    expect(setModel).toHaveBeenCalledTimes(1);
    vi.useFakeTimers({ now: Date.now() + DAY_MS + 1000, toFake: ["Date"] });
    expect((await propose("switch_model_off", third as string))?.proposal?.decision).toBe("made");
  });

  it("can't pass its limit by asking for several at once", async () => {
    await choose({ kind: "models", mode: "own", per_day: 1 });
    const made = await Promise.all((await models()).slice(0, 3).map((model) => propose("switch_model_off", model)));
    expect(made.filter((finding) => finding?.proposal?.decision === "made")).toHaveLength(1);
    expect(setModel).toHaveBeenCalledTimes(1);
  });

  it("asks before it does the same thing again within a week, as someone may have put it back", async () => {
    await choose({ kind: "models", mode: "own", per_day: 5 });
    vi.useFakeTimers({ toFake: ["Date"] });
    expect((await propose("switch_model_off", "text-to-image"))?.proposal?.decision).toBe("made");
    const again = await propose("switch_model_off", "text-to-image");
    expect(again?.proposal?.decision).toBeNull();
    vi.setSystemTime(Date.now() + PROPOSAL_WAITS_MS + 1000);
    expect((await propose("switch_model_off", "text-to-image"))?.proposal?.decision).toBe("made");
  });

  it("counts credit in dollars", async () => {
    await choose({ kind: "credit", mode: "own", per_day: 20 });
    const [first, second, third] = await accounts();
    expect((await propose("add_credit", first as string, 15))?.proposal?.decision).toBe("made");
    expect((await propose("add_credit", second as string, 5.01))?.proposal?.decision).toBeNull();
    expect((await propose("add_credit", third as string, 5))?.proposal?.decision).toBe("made");
    expect(topUp.mock.calls.map(([, money]) => (money as { amount: string }).amount)).toEqual(["15.00", "5.00"]);
  });

  it("leaves one that didn't go through for a person", async () => {
    await choose({ kind: "models", mode: "own", per_day: 5 });
    setModel.mockRejectedValue(new Error("The engine is down."));
    expect(await propose("switch_model_off", "text-to-image")).toMatchObject({ closed_at: null, proposal: { decision: null } });
    expect((await operatorAudit().list(1, { only: "changes" }))[0]?.detail).toBe("failed: switch off a model");
  });

  it("can't even propose what an owner ruled out", async () => {
    await choose({ kind: "accounts", mode: "never", per_day: null });
    const [account] = await accounts();
    await expect(propose("suspend_account", account as string)).rejects.toMatchObject({ code: "change_not_allowed" });
    expect(await findings().list()).toEqual([]);
  });

  it("takes only the choices there are, and leaves the others as they were", async () => {
    for (const wrong of [{ kind: "keys", mode: "asks" }, { kind: "prices", mode: "own", per_day: 5 }, { kind: "models", mode: "own", per_day: 1000 }, { kind: "models", mode: "own" }, { kind: "models", mode: "asks", per_day: 5 }, { kind: "toString", mode: "asks" }, null]) {
      expect(() => agentPermissions({ permissions: [wrong] }), JSON.stringify(wrong)).toThrow(/^Each permission/);
    }
    await choose({ kind: "models", mode: "own", per_day: 5 });
    const after = await choose({ kind: "credit", mode: "never", per_day: null });
    expect(after?.permissions.filter(({ mode }) => mode !== "asks").map(({ kind, mode }) => `${kind} ${mode}`)).toEqual(["models own", "credit never"]);
  });
});
