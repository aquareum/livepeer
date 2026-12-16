import { expect, it } from "vitest";

import { makes } from "./makes";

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
