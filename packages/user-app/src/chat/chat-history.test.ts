import type { AgentMessage, Conversation, UserMessage } from "@livepeer/api-client/types";
import { describe, expect, it } from "vitest";

import { historyOf, mergeConversation, mergeRecents } from "./chat-history";

const user = (id: string, text: string): UserMessage => ({ id, role: "user", text, cast: { slug: "lumen", name: "Lumen", image: null }, agent_model: null, created_at: "2026-11-28T10:00:00Z" });
const agent = (id: string, text: string | null, state: AgentMessage["state"] = "done"): AgentMessage => ({ id, role: "agent", state, steps: state === "done" ? [{ id: "s", kind: "plan", title: "Read the request", detail: "", app: "chat", state: "done" }] : [], text, generation_ids: state === "done" ? ["gen_1"] : [], analysis: null, elapsed_ms: 900, created_at: "2026-11-28T10:00:01Z" });
const conversation = (messages: Conversation["messages"], title = "A lighthouse at dusk"): Conversation => ({ id: "cnv_1", title, updated_at: "2026-11-28T10:00:02Z", messages });

describe("a conversation the device keeps", () => {
  it("sends what each side said, without a turn still being worked on", () => {
    expect(historyOf(conversation([user("m1", "A lighthouse at dusk"), agent("m2", "Picture or video?"), user("m3", "A picture"), agent("m4", null, "working")]))).toEqual([
      { id: "m1", role: "user", text: "A lighthouse at dusk", created_at: "2026-11-28T10:00:00Z" },
      { id: "m2", role: "agent", text: "Picture or video?", created_at: "2026-11-28T10:00:01Z" },
      { id: "m3", role: "user", text: "A picture", created_at: "2026-11-28T10:00:00Z" },
    ]);
  });

  it("sends the ids of what was attached, so a shot can still start from it", () => {
    const picture = { id: "med_1", kind: "image" as const, title: "creature", aspect: "1:1" as const, image: "/api/media/med_1", video: null, artwork: { hues: [0, 0, 0] as [number, number, number], seed: 1 } };
    expect(historyOf(conversation([{ ...user("m1", "Make it dance"), attachments: [picture] }]))[0]).toMatchObject({ text: "Make it dance", attachment_ids: ["med_1"] });
  });

  it("sends only the end of a long conversation", () => {
    const long = conversation(Array.from({ length: 30 }, (_, index) => (index % 2 === 0 ? user(`u${index}`, `Question ${index}`) : agent(`a${index}`, `Answer ${index}`))));
    const sent = historyOf(long);
    expect(sent).toHaveLength(16);
    expect(sent.at(-1)?.text).toBe("Answer 29");
  });

  it("keeps its own copy of finished messages when the instance carried on from the words alone", () => {
    const local = conversation([user("m1", "A lighthouse at dusk"), agent("m2", "Here's the picture.")]);
    const fromInstance = conversation([{ ...user("m1", "A lighthouse at dusk"), cast: null }, { ...agent("m2", "Here's the picture."), steps: [], generation_ids: [] }, user("m3", "Now animate it"), agent("m4", null, "working")], "A lighthouse at dus…");
    const merged = mergeConversation(local, fromInstance);
    expect(merged.messages[0]).toEqual(local.messages[0]);
    expect(merged.messages[1]).toEqual(local.messages[1]);
    expect(merged.messages.slice(2)).toEqual(fromInstance.messages.slice(2));
    expect(merged.title).toBe("A lighthouse at dusk");
  });

  it("lists the instance's and the device's recent conversations once each, newest first", () => {
    const entry = (id: string, at: string) => ({ id, title: id, updated_at: at });
    expect(mergeRecents([entry("a", "2026-11-28T10:00:00Z"), entry("b", "2026-11-28T12:00:00Z")], [entry("a", "2026-11-28T11:00:00Z"), entry("c", "2026-11-27T09:00:00Z")], 12).map((item) => [item.id, item.updated_at])).toEqual([
      ["b", "2026-11-28T12:00:00Z"],
      ["a", "2026-11-28T11:00:00Z"],
      ["c", "2026-11-27T09:00:00Z"],
    ]);
  });
});
