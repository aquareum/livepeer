import type { Offering } from "@livepeer/api-client";
import { describe, expect, it } from "vitest";

import { runOf, runPrice } from "./playground-models";

const rule = { creditsPerUsd: 100, default: 1 };
const rate = (usd: string, unit = "fixed") => ({ price_usd: usd, unit }) as Offering["rate_low"];
const offering = (app: string, extra: Partial<Offering> = {}) => ({ app, modes: ["single-shot"], rate_low: rate("0.4"), rate_high: rate("0.6"), ...extra }) as Offering;
const about = { session: false, known: true };

describe("what the playground runs", () => {
  it("asks for a picture or a video through the generation call, a session's model included", () => {
    expect(runOf(offering("text-to-video"), about)).toMatchObject({ makes: "video", request: { duration_seconds: 5 } });
    expect(runOf(offering("storyboard/fal-flux-schnell", { modes: ["persistent"] }), about)).toMatchObject({ makes: "image" });
  });

  it("sends the request as written where nobody knows how its runners are asked", () => {
    expect(runOf(offering("text-to-video"), { ...about, known: false })).toMatchObject({ makes: null });
    expect(runOf(offering("blueclaw/chat/qwen3.8-27b"), about)?.request).toHaveProperty("messages");
  });

  it("leaves out what only opens a session", () => {
    expect(runOf(offering("live-avatar", { modes: ["persistent"] }), { ...about, session: true })).toBeNull();
    expect(runOf(offering("live-avatar", { modes: ["persistent"] }), about)).toBeNull();
  });

  it("prices a run at what the person is charged, and time by the hour", () => {
    expect(runPrice(offering("x"), { ...rule, default: 1.5 })).toEqual({ credits: 60, most: 90, per: "run" });
    expect(runPrice(offering("x", { rate_low: rate("0.0001", "seconds"), rate_high: null }), rule)).toEqual({ credits: 36, most: null, per: "hour" });
    expect(runPrice(offering("x", { rate_low: null }), rule)).toBeNull();
  });
});
