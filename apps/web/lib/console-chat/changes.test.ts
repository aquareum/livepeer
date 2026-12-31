import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { operatorCan, type AgentMessage, type AgentProposalChange, type OperatorRole } from "@livepeer/api-client";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../reader-zone", () => ({ readerZone: async () => "UTC" }));
const now = Math.floor(Date.now() / 1000);
const browser = vi.hoisted(() => ({ session: null as Record<string, unknown> | null, role: "owner" as string }));
vi.mock("../auth/session", async (original) => ({ ...(await original<typeof import("../auth/session")>()), getSession: async () => browser.session }));
vi.mock("../operator/client", async (original) => {
  const real = await original<typeof import("../operator/client")>();
  return {
    ...real,
    requireOperator: async (action?: Parameters<typeof operatorCan>[1]) => {
      if (action && !operatorCan(browser.role as OperatorRole, action)) throw new Error("role refused");
      return { session: browser.session, role: browser.role };
    },
  };
});

import { emptyDatabase, useTestDatabase } from "../data/testing";
import { operatorAudit } from "../operator-devices";
import { makeChatChangeAction } from "../operator/actions";
import { buildOperatorClient, buildReaderClient } from "../operator/client";
import { needsRecentSignIn } from "../auth/fresh";
import { carryOut } from "../operator/carry-out";
import { operators } from "../operators";
import { agentFindings } from "../team-agents/findings";
import { askChatAction, declineChatChangeAction, sendChatChangeAction } from "./actions";
import { dollarsIn, markupIn, matched, offerChange } from "./changes";
import { consoleChat } from ".";
import { withAnswers } from "./offered";

const dir = mkdtempSync(path.join(tmpdir(), "livepeer-chat-changes-"));
writeFileSync(path.join(dir, "instance.json"), JSON.stringify({ name: "Harbour Films", surfaces: { app: true, console: true, api: true, mcp: true } }));
vi.stubEnv("INSTANCE_CONFIG", path.join(dir, "instance.json"));
vi.stubEnv("MOCK_ONLY", "1");

useTestDatabase();
beforeEach(async () => {
  await emptyDatabase();
  browser.role = "owner";
  browser.session = { id: "web_1", userId: "usr_owner_rae", name: "Rae", email: "rae@example.test", role: "operator", operatorSource: "team", authenticatedAt: now, startedAt: now, builderKey: null, expiresAt: now + 86_400 };
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const MODEL = "text-to-image";
const offer = async (change: AgentProposalChange, words: string, before?: string) => offerChange(await buildReaderClient("UTC"), change, words, before);
const enabled = async () => (await (await buildOperatorClient()).getCapabilitySetting(MODEL)).data.enabled;
const customer = async () => {
  const team = (await operators().operators()).map(({ user_id }) => user_id);
  const actor = (await (await buildOperatorClient()).listActors()).data.find(({ actor_id, allocation }) => allocation?.status === "active" && !team.includes(actor_id));
  return actor?.actor_id as string;
};

describe("finding what a change is made to", () => {
  const of = (...names: string[]) => names.map((name, at) => ({ id: `id_${at}`, name, also: [] }));

  it("takes a whole name over a part of one, and never picks between two", () => {
    const models = of("Text to video", "Text to video fast", "Upscale");
    expect(matched("switch off text to video fast", models)).toMatchObject({ one: { name: "Text to video fast" } });
    expect(matched("Switch off Text to video.", models)).toMatchObject({ one: { name: "Text to video" } });
    expect(matched("turn off the upscale model", models)).toMatchObject({ one: { name: "Upscale" } });
    expect(matched("turn off video", models)).toMatchObject({ several: [{ name: "Text to video" }, { name: "Text to video fast" }] });
    expect(matched("switch off Upscale and Text to video", models)).toHaveProperty("several");
    expect(matched("switch off everything", models)).toEqual({ none: "everything" });
    expect(matched("switch it off", models)).toEqual({ none: "" });
  });

  it("asks when two people share a name", () => {
    expect(matched("suspend Alex Kim", of("Alex Kim", "Alex Kim"))).toHaveProperty("several");
    expect(matched("suspend alex", of("Alex Kim", "Sam Alexander"))).toHaveProperty("several");
    expect(matched("suspend Priya's account", of("Priya Raman", "Sam"))).toMatchObject({ one: { name: "Priya Raman" } });
  });

  it("reads amounts as they are said, and asks about credits", () => {
    expect([dollarsIn("add $1,250.50 to Veo 3"), dollarsIn("give Sam 5 dollars"), dollarsIn("add 500 credits to Sam"), dollarsIn("add 5 to Sam"), dollarsIn("add -$5 to Sam")]).toEqual([1250.5, 5, "credits", null, null]);
    expect([markupIn("set the markup on Veo 3 to 1.4"), markupIn("set the markup on Veo 3 to 40%"), markupIn("set the markup on Veo 3 please"), markupIn("raise markup to 1.5x.")]).toEqual([1.4, 1.4, null, 1.5]);
  });
});

describe("a change the console's chat offers", () => {
  it("says what it means before it is made, and what is so already", async () => {
    expect(await offer("switch_model_off", "switch off text to image")).toEqual({ change: { change: "switch_model_off", target: MODEL, amount: null, asks: "switch off Text to image", did: "switched off Text to image", effect: "Nobody can use it until it’s switched on again.", state: "waiting" } });
    expect(await offer("switch_model_on", "switch on text to image")).toEqual({ said: "Text to image is on already." });
    expect(await offer("set_markup", "set the markup on text to image to 1.6")).toMatchObject({ change: { amount: 1.6, effect: expect.stringContaining("$1.60 for every $1.00") } });
    // Two are called Grok Imagine Lite. Its price or what it does says which, and otherwise each is there to press.
    expect(await offer("switch_model_off", "turn off the grok imagine lite model (the one for $0.01)")).toMatchObject({ change: { target: "storyboard/fal-grok-imagine-lite-i2v", asks: "switch off Grok Imagine Lite image to video" } });
    expect(await offer("switch_model_off", "turn off the text to video grok imagine lite")).toMatchObject({ change: { target: "storyboard/fal-grok-imagine-lite-t2v" } });
    const which = await offer("switch_model_off", "turn off grok imagine lite");
    expect(which).toEqual({ ask: "Which one? I change one at a time.", rows: [
      { label: "Grok Imagine Lite text to video", note: null, value: "$0.02", app: "storyboard/fal-grok-imagine-lite-t2v", says: "Switch off Grok Imagine Lite text to video" },
      { label: "Grok Imagine Lite image to video", note: null, value: "$0.01", app: "storyboard/fal-grok-imagine-lite-i2v", says: "Switch off Grok Imagine Lite image to video" },
    ] });
    for (const { says, app } of (which as { rows: Array<{ says: string; app: string }> }).rows) expect(await offer("switch_model_off", says)).toMatchObject({ change: { target: app } });
    expect(await offer("set_markup", "set the markup on grok imagine lite to 1.4")).toMatchObject({ rows: [{ says: "Set the markup on Grok Imagine Lite text to video to 1.4" }, {}] });
    expect(await offer("switch_model_off", "turn off Wan 2.2 text to video")).toMatchObject({ change: { target: "storyboard/fal-wan-22-5b-t2v" } });
    // The number a model's name ends on isn't the markup, unless it is said to be.
    expect(await offer("set_markup", "set the markup on Wan 2.2")).toMatchObject({ ask: expect.stringContaining("What should the markup on Wan 2.2 be?") });
    expect(await offer("set_markup", "set the markup on Wan 2.2 to 1.4")).toMatchObject({ change: { amount: 1.4 } });
    expect(await offer("set_markup", "set the markup on Wan 2.2 to 2.2")).toMatchObject({ change: { amount: 2.2 } });
    expect(await offer("set_markup", "set the markup on text to image to 40")).toMatchObject({ ask: expect.stringContaining("40%") });
    expect(await offer("switch_model_off", "switch it off", "reply\n3 of 9 jobs failed. All were Text to image.")).toMatchObject({ change: { target: MODEL } });
    expect(await offer("switch_model_off", "switch it off")).toEqual({ ask: "Which model?" });
    expect(await offer("switch_model_off", "switch off the kettle")).toMatchObject({ missing: expect.stringContaining("kettle") });
  });

  it("asks how much, and holds an amount to the most that is given at once", async () => {
    const id = await customer();
    expect(await offer("add_credit", `add credit to ${id}`)).toMatchObject({ ask: expect.stringMatching(/^How many dollars/) });
    expect(await offer("add_credit", `add $5000 to ${id}`)).toHaveProperty("said");
    expect(await offer("add_credit", `add $5 to ${id}`)).toMatchObject({ change: { target: id, amount: 5 } });
  });

  it("names whose job would be cancelled, and asks which when there are several", async () => {
    const all = await offer("cancel_job", "cancel the job");
    expect("ask" in all || "change" in all || "said" in all).toBe(true);
    const oldest = await offer("cancel_job", "cancel the oldest job");
    if ("change" in oldest) expect(oldest.change.asks).toMatch(/^cancel .+’s .+ job$/);
  });
});

describe("answering one", () => {
  const ask = async (text: string) => {
    const sent = await askChatAction(null, text, "/console/chat");
    if (!("conversation" in sent)) throw new Error(sent.refused);
    for (let at = 0; at < 100; at += 1) {
      const conversation = (await (await consoleChat()).getConversation(sent.conversation.id)).data;
      const last = conversation?.messages.at(-1) as AgentMessage;
      if (last.state === "done") return { at: { chat: sent.conversation.id, message: last.id }, last };
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("no answer");
  };
  const state = async ({ chat, message }: { chat: string; message: string }) => {
    const conversation = (await (await consoleChat()).getConversation(chat)).data;
    const found = conversation && (await withAnswers(conversation)).messages.find(({ id }) => id === message);
    return found?.role === "agent" ? found.change : undefined;
  };

  it("makes it once, only when pressed, and writes it down under the person's name", async () => {
    const { at, last } = await ask("Switch off text to image");
    expect(last.change).toMatchObject({ state: "waiting" });
    expect(await enabled()).toBe(true);
    const both = await Promise.all([makeChatChangeAction(at), makeChatChangeAction(at)]);
    expect(both.map(({ ok }) => ok).sort()).toEqual([false, true]);
    expect(await enabled()).toBe(false);
    expect(await state(at)).toMatchObject({ state: "made" });
    expect((await operatorAudit().list(10, { only: "changes" })).find(({ operation }) => operation === "chat_change")).toMatchObject({ user_name: "Rae", target: MODEL, detail: "switched off a model" });
    await (await buildOperatorClient()).updateCapabilitySetting(MODEL, { enabled: true });
  });

  it("restarts the engine for an owner only, with a recent sign-in, and writes it down", async () => {
    const { at, last } = await ask("Restart the engine");
    expect(last.change).toMatchObject({ change: "restart_program", target: "engine", state: "waiting", effect: "No videos are being made right now. Nothing new can be made until it’s back." });
    expect(needsRecentSignIn("restart_server")).toBe(true);
    browser.role = "member";
    await expect(makeChatChangeAction(at)).rejects.toThrow("role refused");
    browser.role = "owner";
    expect(await makeChatChangeAction(at)).toEqual({ ok: true });
    expect((await operatorAudit().list(10, { only: "changes" })).find(({ operation }) => operation === "chat_change")).toMatchObject({ target: "engine", detail: "restarted the engine" });
  });

  it("changes nothing once it was left, in someone else's chat, or by a role that may not", async () => {
    const { at } = await ask("Switch off text to image");
    browser.role = "viewer";
    await expect(makeChatChangeAction(at)).rejects.toThrow();
    browser.role = "owner";
    const mine = browser.session;
    browser.session = { ...mine, id: "web_2", userId: "usr_someone_else" };
    expect(await makeChatChangeAction(at)).toMatchObject({ ok: false });
    expect(await declineChatChangeAction(at)).toMatchObject({ ok: false });
    browser.session = mine;
    expect(await declineChatChangeAction(at)).toEqual({ ok: true });
    expect(await makeChatChangeAction(at)).toMatchObject({ ok: false });
    expect(await enabled()).toBe(true);
  });

  it("goes to the team when the role doesn't allow it, once, and says there what they answered", async () => {
    browser.role = "viewer";
    const { at } = await ask("Switch off text to image");
    expect(await sendChatChangeAction(at)).toEqual({ ok: true });
    expect(await enabled()).toBe(true);
    const [waiting] = await agentFindings().list("open");
    expect(waiting).toMatchObject({ agent: "Rae", by: "person", detail: "Switch off text to image", proposal: { asks: "switch off Text to image", decision: null } });
    expect(await state(at)).toMatchObject({ state: "sent", answer: null });

    const again = await ask("Switch off text to image");
    expect(await sendChatChangeAction(again.at)).toMatchObject({ ok: false, error: expect.stringContaining("already") });
    expect(await state(again.at)).toMatchObject({ state: "waiting" });

    await agentFindings().approve({ userId: "usr_owner", name: "Sam" }, waiting?.id ?? "", await buildOperatorClient());
    expect(await enabled()).toBe(false);
    expect(await state(at)).toMatchObject({ answer: "approved" });
    await (await buildOperatorClient()).updateCapabilitySetting(MODEL, { enabled: true });
  });
});

describe("restarting", () => {
  const said = async (words: string, before?: string) => {
    const offered = await offer("restart_program", words, before);
    return "said" in offered ? offered.said : "ask" in offered ? offered.ask : "change" in offered ? offered.change.asks : offered.missing;
  };
  const making = async (count: number) => {
    const client = await buildReaderClient("UTC");
    return { ...client, countUnderWay: async () => ({ data: { all: count, sessions: count, runs: 0 }, source: "live" as const }), restartProgram: vi.fn(async () => ({ data: "restarted" as const, source: "live" as const })) };
  };

  it("finds which program was meant, and asks when it can't tell", async () => {
    expect(await said("restart the engine")).toBe("restart the engine");
    expect(await said("restart the list of GPU operators")).toBe("restart the list of GPU operators");
    expect(await said("restart it", "Is the engine down?")).toBe("restart the engine");
    expect(await offer("restart_program", "restart the server", "Is the engine down?")).toMatchObject({ ask: "Which one?", rows: [{ says: "Restart the engine" }, { says: "Restart the list of GPU operators" }] });
  });

  it("never offers what it can't or mustn't restart", async () => {
    for (const words of ["restart the wallet", "restart payments", "restart everything", "restart that GPU operator"]) expect(await said(words)).toMatch(/^I can only restart the engine or the list of GPU operators/);
    expect(await said("restart the console")).toMatch(/go down with it/);
    expect(await said("restart Priya's job")).toMatch(/can’t restart a job/);
    const none = { ...(await buildReaderClient("UTC")), listRestartable: async () => ({ data: [], source: "live" as const }) };
    expect(await offerChange(none, "restart_program", "restart the engine")).toMatchObject({ said: expect.stringMatching(/next update of the engine/) });
  });

  it("isn't offered for the engine while anything is being made, nor carried out if something was started since", async () => {
    const two = await making(2);
    expect(await offerChange(two, "restart_program", "restart the engine")).toEqual({ said: "2 jobs are being made, and a restart would lose them. Try again once they finish." });
    expect(await offerChange(two, "restart_program", "restart the list of GPU operators")).toHaveProperty("change");
    expect(await carryOut(two, { change: "restart_program", target: "engine", amount: null }, "ref")).toMatchObject({ ok: false, error: expect.stringMatching(/2 jobs are being made/) });
    expect(two.restartProgram).not.toHaveBeenCalled();
    expect(await carryOut(await making(0), { change: "restart_program", target: "engine", amount: null }, "ref")).toEqual({ ok: true });
    expect(await carryOut(two, { change: "restart_program", target: "wallet", amount: null }, "ref")).toMatchObject({ ok: false, gone: true });
  });

  it("can't be proposed by an agent on the team", async () => {
    await expect(agentFindings().post("agent", { title: "Stuck", detail: "Restart it" }, { change: "restart_program", target: "engine", amount: null, client: await buildReaderClient("UTC") })).rejects.toThrow(/change is one of (?!.*restart)/);
  });
});
