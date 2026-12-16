import { expect, it } from "vitest";

import { byModelGroup, makes, modelGroup } from "./makes";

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
