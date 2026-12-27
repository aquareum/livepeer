import { describe, expect, it } from "vitest";

import type { Offering } from "../types";
import { listedOnce, offeringFor } from "./sizes";

const GROK = "storyboard/fal-grok-imagine-lite-t2v";
const FLUX = "storyboard/fal-flux-schnell";

const sold = (app: string, usd: string, runners = 15): Offering => {
  const rate = { amount: "1", currency: "wei", unit: "fixed", price_usd: usd, source: "orchestrator", observed_at: "", observed_by: "" } as Offering["rate_low"];
  return { app, modes: ["persistent"], rate_low: rate, rate_high: rate, rate_status: "available", stale: false, runner_count: runners, ready_count: runners, observed_at: "" };
};

/** Some of what the network listed on 25 December 2026, dearest first, as nothing promises an order. */
const NETWORK = [
  sold(`${GROK}--1080p5s`, "0.70"),
  sold(`${GROK}--720p15s`, "0.45"),
  sold(`${GROK}--720p11s`, "0.33"),
  sold(`${GROK}--720p5s`, "0.15"),
  sold(`${GROK}--480p5s`, "0.10"),
  sold(`${FLUX}--15mp`, "0.045"),
  sold(`${FLUX}--8mp`, "0.024", 14),
  sold("storyboard/fal-kling-o3-t2v--480p3s", "0.20"),
  sold("text-to-image", "0.02"),
];

describe("offeringFor", () => {
  it.each([
    ["720p", 5, "720p5s"],
    ["480p", 5, "480p5s"],
    ["480p", 6, "720p11s"],
    ["720p", 6, "720p11s"],
    ["720p", 15, "720p15s"],
  ])("gives a %s video of %i seconds %s", (resolution, seconds, size) => {
    expect(offeringFor(GROK, { resolution, seconds }, NETWORK)?.app).toBe(`${GROK}--${size}`);
  });

  it("gives a picture the cheapest size", () => {
    expect(offeringFor(FLUX, { resolution: null, seconds: null }, NETWORK)?.app).toBe(`${FLUX}--8mp`);
  });

  it("gives MiniMax H3 its 768-line size, never the dearer 2K ones", () => {
    const H3 = "storyboard/fal-minimax-h3-t2v";
    const listed = [sold(`${H3}--2k6s`, "0.78"), sold(`${H3}--768p8s`, "0.48"), sold(`${H3}--768p5s`, "0.30")];
    for (const resolution of [null, "720p"]) expect(offeringFor(H3, { resolution, seconds: 5 }, listed)?.app).toBe(`${H3}--768p5s`);
    expect(offeringFor(H3, { resolution: "720p", seconds: 8 }, listed)?.app).toBe(`${H3}--768p8s`);
  });

  it("doesn't take a size that names no lines for one that was asked for, where others of the model do", () => {
    const TURN = "storyboard/fal-pixverse-transition";
    const listed = [sold(`${TURN}--2s`, "0.10"), sold(`${TURN}--540p2s`, "0.08"), sold(`${TURN}--540p9s`, "0.36"), sold(`${TURN}--720p12s`, "0.60")];
    expect(offeringFor(TURN, { resolution: "540p", seconds: 2 }, listed)?.app).toBe(`${TURN}--540p2s`);
    expect(offeringFor(TURN, { resolution: "540p", seconds: 5 }, listed)?.app).toBe(`${TURN}--540p9s`);
    expect(offeringFor(TURN, { resolution: "1080p", seconds: 2 }, listed)).toBeUndefined();
    expect(offeringFor("storyboard/fal-wan-22-5b-t2v", { resolution: "720p", seconds: 4 }, [sold("storyboard/fal-wan-22-5b-t2v--4s", "0.45")])?.app).toBe("storyboard/fal-wan-22-5b-t2v--4s");
  });

  it("reads the sizes named 2k and 4k", () => {
    const VEO = "storyboard/fal-veo-t2v";
    const listed = [sold(`${VEO}--720p4s`, "0.60"), sold(`${VEO}--4k4s`, "1.40"), sold(`${VEO}--4k6s`, "2.10")];
    expect(offeringFor(VEO, { resolution: "720p", seconds: 4 }, listed)?.app).toBe(`${VEO}--720p4s`);
    expect(offeringFor(VEO, { resolution: "1080p", seconds: 4 }, listed)?.app).toBe(`${VEO}--4k4s`);
    expect(offeringFor(VEO, { resolution: "720p", seconds: 6 }, listed)?.app).toBe(`${VEO}--4k6s`);
  });

  it("has nothing for a request no size covers, and a dear size for one that needs it", () => {
    expect(offeringFor(GROK, { resolution: "720p", seconds: 16 }, NETWORK)).toBeUndefined();
    expect(offeringFor(GROK, { resolution: "1080p", seconds: 5 }, NETWORK)?.app).toBe(`${GROK}--1080p5s`);
  });

  it("never picks a size it can't read or that has no price", () => {
    const unpriced = { ...sold(`${GROK}--480p4s`, "0.01"), rate_high: null };
    expect(offeringFor(GROK, { resolution: null, seconds: 3 }, [sold(`${GROK}--c10`, "0.01"), unpriced, ...NETWORK])?.app).toBe(`${GROK}--480p5s`);
  });

  it("uses the plain name where the network has it", () => {
    expect(offeringFor(FLUX, { resolution: null, seconds: null }, [...NETWORK, sold(FLUX, "0.0008")])?.app).toBe(FLUX);
    expect(offeringFor("text-to-image", { resolution: null, seconds: null }, NETWORK)?.app).toBe("text-to-image");
  });
});

describe("listedOnce", () => {
  it("lists a model this instance asks for once, from its cheapest price to its dearest", () => {
    const listed = listedOnce(NETWORK);
    expect(listed.map((offering) => offering.app)).toEqual([GROK, FLUX, "storyboard/fal-kling-o3-t2v--480p3s", "text-to-image"]);
    expect(listed[0]).toMatchObject({ rate_low: { price_usd: "0.10" }, rate_high: { price_usd: "0.70" } });
    expect(listed[1]).toMatchObject({ runner_count: 15, ready_count: 15 });
  });

  it("leaves out a model that has no size it can use", () => {
    expect(listedOnce([sold(`${GROK}--c10`, "0.70")])).toEqual([]);
  });
});
