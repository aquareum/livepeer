import { describe, expect, it } from "vitest";

import { byModel, byModelGroup, makes, modelGroup, modelMatches, modelTabs, modelWords, sizeWords } from "./makes";
import type { RatePoint } from "./types";

it.each([
  ["text-to-video", "video"],
  ["storyboard/fal-kling-o3-t2v", "video"],
  ["live-video-to-video", "video"],
  ["transcode/ffmpeg-h264", "video"],
  ["text-to-image", "image"],
  ["image-edit", "image"],
  ["ffmpeg-extract-frame", "image"],
  ["text-to-speech", "audio"],
  ["music", "audio"],
  ["video-understanding", "text"],
  ["image-to-text", "text"],
  ["chat", "text"],
  ["something-new", "other"],
])("reads what %s gives back as %s", (app, kind) => expect(makes(app)).toBe(kind));

it.each([
  ["text-to-video", "Video"],
  ["live-video-to-video", "Video"],
  ["storyboard/fal-flux-schnell", "Image"],
  ["storyboard/fal-kontext-edit--4mp", "Image"],
  ["storyboard/fal-kling-o3-t2v--720p5s", "Video"],
  ["something-new", "Other"],
  ["image-edit", "Image"],
  ["music", "Audio"],
  ["video-understanding", "Text"],
  ["blueclaw/chat/qwen3.8-27b", "Text"],
  ["video-transcode", "Processing"],
  ["live-transcode", "Processing"],
  ["live-delivery", "Processing"],
  ["transcode/ffmpeg-h264", "Processing"],
  ["ffmpeg-extract-frame", "Processing"],
  ["ffprobe-metadata", "Processing"],
])("lists %s under %s", (app, group) => expect(modelGroup(app)).toBe(group));

it("groups a list in a fixed order, keeps the order within each, and leaves out empty groups", () => {
  expect(byModelGroup(["live-transcode", "music", "text-to-video", "image-to-video"], (app) => app)).toEqual([
    { group: "Video", items: ["text-to-video", "image-to-video"] },
    { group: "Audio", items: ["music"] },
    { group: "Processing", items: ["live-transcode"] },
  ]);
});

it.each([
  ["storyboard/fal-kling-o3-t2v--720p5s", "Kling o3 text to video", "720p, 5 seconds"],
  ["storyboard/fal-seedance-25-ref2v--10s", "Seedance 25 references to video", "10 seconds"],
  ["storyboard/fal-ray-32-t2v--720p5s", "Luma Ray 3.2", "720p, 5 seconds"],
  // Two models share this name, so each says what it does.
  ["storyboard/fal-grok-imagine-lite-t2v", "Grok Imagine Lite text to video", null],
  ["storyboard/fal-grok-imagine-lite-i2v", "Grok Imagine Lite image to video", null],
  ["storyboard/fal-flux-dev--1mp", "Flux dev", "1 megapixel"],
  ["storyboard/fal-flux-dev--8mp", "Flux dev", "8 megapixels"],
  ["storyboard/fal-grok-tts--long", "Grok text to speech", "long"],
  ["text-to-video", "Text to video", null],
])("says %s in words", (app, model, size) => {
  expect(modelWords(app)).toBe(model);
  expect(sizeWords(app)).toBe(size);
});

describe("a list with each model once", () => {
  const priced = (app: string, usd: string, unit = "fixed") => ({ app, rate_low: { price_usd: usd, unit } as RatePoint });
  const list = byModel([priced("music", "0.05"), priced("x/fal-kling-t2v--720p5s", "0.3"), priced("x/fal-kling-t2v--480p5s", "0.2"), priced("text-to-video", "0.4"), priced("chat", "0.001"), priced("chat", "0.002", "seconds")], (item) => item);

  it("puts a model's sizes together, cheapest first, and keeps two ways of pricing apart", () => {
    expect(list.map(({ model, items }) => [model, items.map(({ app }) => app)])).toEqual([
      ["x/fal-kling-t2v", ["x/fal-kling-t2v--480p5s", "x/fal-kling-t2v--720p5s"]],
      ["text-to-video", ["text-to-video"]],
      ["music", ["music"]],
      ["chat", ["chat"]],
      ["chat", ["chat"]],
    ]);
    expect(new Set(list.map(({ key }) => key)).size).toBe(list.length);
  });

  it("finds a model by any words of its name, and counts what was found by type", () => {
    const found = list.filter((entry) => modelMatches(entry, " video  kling "));
    expect(found.map(({ model }) => model)).toEqual(["x/fal-kling-t2v"]);
    expect(modelTabs(list, found).map(({ label }) => label)).toEqual(["All 1", "Video 1", "Audio 0", "Text 0"]);
    expect(list.every((entry) => modelMatches(entry, ""))).toBe(true);
  });
});
