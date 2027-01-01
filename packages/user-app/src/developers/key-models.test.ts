import type { StudioMedium, StudioMode } from "@livepeer/api-client/types";
import { describe, expect, it } from "vitest";

import { exampleCall } from "./key-models";

const mode = (app: string, more: Partial<StudioMode> = {}): StudioMode => ({ value: "any", label: "", placeholder: "", words_placeholder: "", app, available: true, durations: null, inputs: [], input_app: null, models: [], needs_input: false, ...more });
const medium = (kind: StudioMedium["kind"], modes: StudioMode[]): StudioMedium => ({ kind, label: "", aspects: null, resolutions: null, prompt_limit: 1, max_variants: 1, empty: { title: "", body: "" }, modes });
const picture = medium("image", [mode("text-to-image")]);

describe("the call a new key starts from", () => {
  it("makes a video from words, or a picture where no video can be", () => {
    expect(exampleCall([picture, medium("video", [mode("text-to-video")])]).call?.body).toMatchObject({ kind: "video", app: "text-to-video", duration_seconds: 5 });
    for (const not of [{ available: false }, { needs_input: true }, { inputs: [{ role: "first_frame", label: "", accepts: ["image"], required: true }] }] satisfies Array<Partial<StudioMode>>) {
      expect(exampleCall([medium("video", [mode("image-to-video", not)]), picture]).call?.body).toMatchObject({ kind: "image", app: "text-to-image" });
    }
    expect(exampleCall([])).toEqual({ call: null, model: null });
  });
});
