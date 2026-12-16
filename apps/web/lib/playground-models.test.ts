import type { Offering } from "@livepeer/api-client";
import { describe, expect, it } from "vitest";

import { inOrder, playgroundModel, runPrice } from "./playground-models";

const rule = { creditsPerUsd: 100, default: 1 };
const rate = (usd: string, unit = "fixed") => ({ price_usd: usd, unit }) as Offering["rate_low"];
const offering = (app: string, extra: Partial<Offering> = {}) => ({ app, modes: ["single-shot"], rate_low: rate("0.4"), rate_high: rate("0.6"), ...extra }) as Offering;
const about = { name: "A model", session: false, known: true };

describe("what the playground runs", () => {
  it("asks for a picture or a video through the generation call, a session's model included", () => {
    expect(playgroundModel(offering("text-to-video"), about, rule)).toMatchObject({ makes: "video", request: { duration_seconds: 5 } });
    expect(playgroundModel(offering("storyboard/fal-flux-schnell", { modes: ["persistent"] }), about, rule)).toMatchObject({ makes: "image" });
  });

  it("sends the request as written where nobody knows how its runners are asked", () => {
    expect(playgroundModel(offering("text-to-video"), { ...about, known: false }, rule)).toMatchObject({ makes: null });
    expect(playgroundModel(offering("blueclaw/chat/qwen3.8-27b"), about, rule)?.request).toHaveProperty("messages");
  });

  it("leaves out what only opens a session", () => {
    expect(playgroundModel(offering("live-avatar", { modes: ["persistent"] }), { ...about, session: true }, rule)).toBeNull();
    expect(playgroundModel(offering("live-avatar", { modes: ["persistent"] }), about, rule)).toBeNull();
  });

  it("prices a run at what the person is charged, and time by the hour", () => {
    expect(runPrice(offering("x"), { ...rule, default: 1.5 })).toEqual({ credits: 60, most: 90, per: "run" });
    expect(runPrice(offering("x", { rate_low: rate("0.0001", "seconds"), rate_high: null }), rule)).toEqual({ credits: 36, most: null, per: "hour" });
    expect(runPrice(offering("x", { rate_low: null }), rule)).toBeNull();
  });

  it("starts on a picture", () => {
    const models = ["chat", "text-to-video", "text-to-image"].flatMap((app) => playgroundModel(offering(app), about, rule) ?? []);
    expect(inOrder(models).map(({ app }) => app)).toEqual(["text-to-image", "text-to-video", "chat"]);
  });
});
