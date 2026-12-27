import type { Generation, GenerationInput, Offering } from "@livepeer/api-client/types";
import { describe, expect, it } from "vitest";

import { beforeOf, changeRequest, changedFrom, changerOf, takesOf } from "./changes";
import { castInput, inputsFrom, MEDIUMS, requestWithInputs } from "./mediums";

const offering = (app: string): Offering => ({ app, modes: ["single-shot"] }) as unknown as Offering;
const source = (media_id: string, image: string | null = null, kind: "image" | "video" = "image"): GenerationInput => ({ role: "source", media_id, kind, title: "Harbour", image });
const shot = (n: number, inputs: GenerationInput[] = [], extra: Partial<Generation> = {}): Generation =>
  ({ id: `gen_${n}`, media_id: `med_${n}`, state: "succeeded", inputs, image: `/${n}.webp`, video: null, artwork: { seed: n }, created_at: `2026-12-26T12:00:0${n}Z`, request: { kind: "image", app: "text-to-image", prompt: "A harbour", aspect: "16:9", duration_seconds: null, resolution: null }, ...extra }) as unknown as Generation;

const first = shot(1);
const snow = shot(2, [source("med_1", "/1.webp")]);
const night = shot(3, [source("med_2", "/2.webp")]);
const other = shot(4);
const all = [other, night, snow, first];

describe("changing a finished shot", () => {
  it("runs on what the Edit mode runs on, and isn't offered where nothing does", () => {
    expect(changerOf("image", [offering("text-to-image"), offering("image-edit")], [])).toBe("image-edit");
    expect(changerOf("image", [offering("image-edit")], ["image:edit"])).toBeNull();
    expect(changerOf("video", [offering("image-edit"), offering("text-to-video")], [])).toBeNull();
    expect(changerOf("audio", [offering("music")], [])).toBeNull();
  });

  it("asks for the same shape, from the shot in the library, in the new words alone", () => {
    expect(changeRequest(first, "image-edit", "  Let it snow ")).toEqual({ kind: "image", app: "image-edit", prompt: "Let it snow", aspect: "16:9", duration_seconds: null, resolution: null, source: "med_1" });
    expect(changeRequest({ ...first, media_id: null }, "image-edit", "Let it snow")).toBeNull();
  });

  it("knows what a shot was changed from, and every version of it from any of them", () => {
    expect(changedFrom(night, all)?.id).toBe("gen_2");
    expect(changedFrom(first, all)).toBeNull();
    for (const one of [first, snow, night]) expect(takesOf(one, all).map(({ id }) => id)).toEqual(["gen_1", "gen_2", "gen_3"]);
    expect(takesOf(other, all).map(({ id }) => id)).toEqual(["gen_4"]);
    // One still being made isn't a version yet, but shows the ones there are.
    const making = shot(5, [source("med_3")], { state: "running", media_id: null });
    expect(takesOf(making, [making, ...all]).map(({ id }) => id)).toEqual(["gen_1", "gen_2", "gen_3"]);
  });

  it("holds it against the picture it came from when this visit doesn't have the shot, but never against a still of a video", () => {
    expect(beforeOf(snow, all)).toBe(first);
    expect(beforeOf(snow, [snow])).toMatchObject({ image: "/1.webp", video: null });
    expect(beforeOf(shot(6, [source("med_9", "/9.webp", "video")]), [])).toBeNull();
    expect(beforeOf(first, all)).toBeNull();
  });
});

describe("a character cast in a shot", () => {
  it("is its first frame, by the portrait's address, and is there again when the shot is reused", () => {
    const slots = MEDIUMS.video.modes[0]?.slots ?? [];
    const asked = requestWithInputs(first.request, slots, [castInput({ name: "Juno", image: "/characters/juno-live.webp" })]);
    expect(asked).toMatchObject({ first_frame: "/characters/juno-live.webp" });
    expect(inputsFrom({ ...first, inputs: [{ role: "first_frame", media_id: null, kind: "image", title: "First frame", image: "/characters/juno-live.webp" }] }, slots)[0]).toMatchObject({ id: "/characters/juno-live.webp" });
  });
});
