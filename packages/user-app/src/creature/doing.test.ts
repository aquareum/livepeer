import type { AgentStep, Generation, GenerationState, MediaKind } from "@livepeer/api-client/types";
import { describe, expect, it } from "vitest";

import { LONG_SECONDS, doingNow, doneWith } from "./doing";

const step = (kind: AgentStep["kind"], app: string | null = null): AgentStep => ({ id: "s", kind, title: "", detail: "", app, state: "running" });
const working = (running?: AgentStep, ids: string[] = []) => ({ state: "working" as const, steps: running ? [running] : [], generation_ids: ids });
const over = { state: "done" as const, steps: [], generation_ids: [] };
const made = (state: GenerationState, kind: MediaKind = "video", code: string | null = null) =>
  ({ state, progress: null, created_at: "2026-12-31T00:00:00Z", request: { kind }, failure: code ? { code, message: "" } : null }) as unknown as Generation;
const soon = () => 3;

describe("what the agent is doing", () => {
  it("follows the turn's own steps", () => {
    expect(doingNow(working(), [], soon)).toMatchObject({ mood: "read", says: "Reading your idea" });
    expect(doingNow(working(step("plan")), [], soon)).toMatchObject({ mood: "read" });
    expect(doingNow(working(step("tool", "chat")), [], soon)).toMatchObject({ mood: "make", says: "Setting it up" });
    expect(doingNow(working(step("tool", "video-understanding")), [], soon)).toMatchObject({ mood: "check", says: "Watching the video" });
    expect(doingNow(working(step("tool", "music")), [], soon)).toMatchObject({ says: "Making the sound" });
    expect(doingNow(working(step("review", "video-understanding")), [made("succeeded")], soon)).toMatchObject({ mood: "check", says: "Checking the shot" });
  });

  it("goes on for as long as something is being made, after the reply too", () => {
    expect(doingNow(over, [made("queued")], soon)).toMatchObject({ mood: "wait", says: "Waiting its turn", since: null });
    expect(doingNow(over, [made("running", "image")], soon)).toMatchObject({ mood: "make", says: "Making the picture" });
    expect(doingNow(over, [made("running"), made("queued")], () => LONG_SECONDS)).toMatchObject({ mood: "long", says: "Making the shots" });
    expect(doingNow(over, [made("succeeded")], soon)).toBeNull();
  });

  it("doesn't say something waits its turn before the step that makes it", () => {
    expect(doingNow(working(step("tool", "chat")), [made("queued")], soon)).toMatchObject({ says: "Setting it up" });
    expect(doingNow(working(step("tool", "text-to-video")), [made("queued")], soon)).toMatchObject({ mood: "wait" });
  });

  it("never says it is making something that then turns out to wait", () => {
    const makes = step("tool", "text-to-video");
    expect(doingNow(working(makes, ["g"]), [], soon)).toMatchObject({ says: "Setting it up" });
    expect(doingNow(working(makes, ["g"]), [made("succeeded")], soon)).toMatchObject({ mood: "check", says: "Checking the shot" });
  });

  it("ends on how it came out", () => {
    const text = { text: "Here it is.", generation_ids: ["g"] };
    expect(doneWith(text, [made("succeeded")], true)).toMatchObject({ mood: "ready", says: "Ready to watch" });
    expect(doneWith(text, [made("succeeded")], false)).toMatchObject({ mood: "rest", says: "" });
    expect(doneWith(text, [made("failed")], true)).toMatchObject({ mood: "fail" });
    expect(doneWith(text, [made("failed", "video", "cancelled")], true)).toMatchObject({ mood: "rest", says: "Cancelled" });
    expect(doneWith({ text: "Just his eyes, or his whole face? Either is quick.", generation_ids: [] }, [], true)).toMatchObject({ mood: "ask" });
  });
});
