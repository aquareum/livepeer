import "fake-indexeddb/auto";

import type { Conversation, Generation, GenerationState, MediaKind } from "@livepeer/api-client/types";
import { describe, expect, it } from "vitest";

import { keepChat, lastMade } from "./device-chats";

const chat = (id: string, day: number, made: string[]) =>
  ({ id, title: `Chat ${id}`, updated_at: `2026-12-${day}T10:00:00.000Z`, messages: [{ id: `${id}-m`, role: "agent", generation_ids: made }] }) as unknown as Conversation;
const generation = (id: string, state: GenerationState, kind: MediaKind = "video") => [id, { id, state, request: { kind }, image: null, video: `/v/${id}`, artwork: { hues: [1, 2, 3], seed: 1 } } as unknown as Generation] as const;

describe("what to pick up from", () => {
  it("is the newest conversation that made something, by its last one", async () => {
    await keepChat("me", chat("old", 10, ["a"]), Object.fromEntries([generation("a", "succeeded")]));
    await keepChat("me", chat("film", 20, ["b", "c", "d", "e"]), Object.fromEntries([generation("b", "succeeded"), generation("c", "succeeded", "image"), generation("d", "succeeded"), generation("e", "failed")]));
    await keepChat("me", chat("talk", 30, []), {});
    expect(await lastMade("me")).toMatchObject({ id: "film", title: "Chat film", kind: "video", count: 2, video: "/v/d" });
  });

  it("is nothing for someone who has made nothing here, whoever else has", async () => {
    expect(await lastMade("someone else")).toBeNull();
  });
});
