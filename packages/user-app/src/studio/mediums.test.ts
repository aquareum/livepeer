import type { Offering } from "@livepeer/api-client/types";
import { describe, expect, it } from "vitest";

import { MEDIUMS, describeStudio, offeringsFor, shortfallWords, startingFrame, studioModes, withdrawnModes } from "./mediums";

const offering = (app: string): Offering => ({ app, modes: ["single-shot"] }) as unknown as Offering;
const network = ["text-to-video", "image-to-video", "text-to-image", "image-edit", "music"].map(offering);

describe("the studio an instance offers", () => {
  it("offers everything the network has when the operator hasn't changed anything", () => {
    expect(withdrawnModes(network, network)).toEqual([]);
    expect(describeStudio(network).map((medium) => medium.kind)).toEqual(["video", "image", "audio"]);
  });

  it("withdraws a mode the network offers but the instance doesn't", () => {
    const offered = network.filter((entry) => entry.app !== "image-edit");
    expect(withdrawnModes(network, offered)).toEqual(["image:edit"]);
    expect(studioModes("image", ["image:edit"]).map((mode) => mode.value)).toEqual(["create"]);
    const image = describeStudio(network, offered).find((medium) => medium.kind === "image");
    expect(image?.modes.map((mode) => mode.value)).toEqual(["create"]);
  });

  it("keeps a mode the network doesn't offer, shown as unavailable", () => {
    const video = describeStudio(network).find((medium) => medium.kind === "video");
    expect(video?.modes.find((mode) => mode.value === "edit")).toMatchObject({ available: false });
  });

  it("runs a mode on a session endpoint the app knows how to ask, and on no other session", () => {
    const session = (app: string): Offering => ({ app, modes: ["persistent"] }) as unknown as Offering;
    const sessions = ["storyboard/fal-flux-schnell", "storyboard/fal-grok-imagine-lite-t2v", "storyboard/fal-kling-o3-t2v", "live/sd-turbo"].map(session);
    const studio = describeStudio(sessions);
    expect(studio.map((medium) => medium.kind)).toEqual(["video", "image", "audio"]);
    expect(studio.find((medium) => medium.kind === "image")?.modes.find((mode) => mode.value === "create")).toMatchObject({ app: "storyboard/fal-flux-schnell", available: true });
    // From words alone: nothing on offer starts from a frame, so the mode shows no slots.
    expect(studio.find((medium) => medium.kind === "video")?.modes.find((mode) => mode.value === "frames")).toMatchObject({ app: "storyboard/fal-grok-imagine-lite-t2v", available: true, inputs: [], input_app: null });
    expect(studio.find((medium) => medium.kind === "video")?.modes.find((mode) => mode.value === "edit")).toMatchObject({ available: false });
  });

  it("lists session endpoints first, Luma Ray leading as in chat, then the rest in the network's order", () => {
    const session = (app: string): Offering => ({ app, modes: ["persistent"] }) as unknown as Offering;
    const listed = [offering("text-to-video"), ...["storyboard/fal-grok-imagine-lite-t2v", "storyboard/fal-grok-imagine-video-t2v", "storyboard/fal-ray-32-t2v", "storyboard/fal-wan-22-5b-t2v"].map(session)];
    const frames = MEDIUMS.video.modes.find((mode) => mode.value === "frames")!;
    expect(offeringsFor(frames, listed).map((entry) => entry.app)).toEqual([
      "storyboard/fal-ray-32-t2v",
      "storyboard/fal-wan-22-5b-t2v",
      "storyboard/fal-grok-imagine-video-t2v",
      "storyboard/fal-grok-imagine-lite-t2v",
      "text-to-video",
    ]);
  });

  it("drops a medium with every mode withdrawn", () => {
    const offered = network.filter((entry) => entry.app !== "music");
    const studio = describeStudio(network, offered);
    expect(studio.find((medium) => medium.kind === "audio")?.modes.map((mode) => mode.value)).toEqual(["voice"]);
    const noImages = network.filter((entry) => !["text-to-image", "image-edit"].includes(entry.app));
    expect(describeStudio(network, noImages).map((medium) => medium.kind)).toEqual(["video", "audio"]);
  });

  it("says what each mode takes, and which capability a draft runs once it has an input", () => {
    const video = describeStudio(network).find((medium) => medium.kind === "video")!;
    const frames = video.modes.find((mode) => mode.value === "frames")!;
    expect(frames).toMatchObject({ app: "text-to-video", input_app: "image-to-video", needs_input: false });
    expect(frames.inputs).toEqual([
      { role: "first_frame", label: "First frame", accepts: ["image"], required: false },
      { role: "last_frame", label: "Last frame", accepts: ["image"], required: false },
    ]);
    const references = video.modes.find((mode) => mode.value === "references")!;
    expect(references).toMatchObject({ app: "image-to-video", input_app: null, needs_input: true });
    expect(references.inputs.map((slot) => [slot.role, slot.required])).toEqual([["reference", true], ["reference", false], ["reference", false]]);
    const image = describeStudio(network).find((medium) => medium.kind === "image")!;
    expect(image.modes.find((mode) => mode.value === "edit")?.inputs.map((slot) => slot.role)).toEqual(["source", "reference"]);
    expect(image.modes.find((mode) => mode.value === "create")?.inputs).toEqual([]);
  });

  it("offers no frames where nothing can start a shot from one", () => {
    const wordsOnly = network.filter((entry) => entry.app !== "image-to-video");
    const frames = describeStudio(wordsOnly).find((medium) => medium.kind === "video")!.modes.find((mode) => mode.value === "frames")!;
    expect(frames).toMatchObject({ app: "text-to-video", input_app: null, inputs: [], available: true });
  });
});

describe("why Generate is off when the balance is short", () => {
  it("says what the person has and what the draft needs", () => {
    expect(shortfallWords(26, 30)).toBe("You have 26 credits. This needs 30.");
    expect(shortfallWords(1, 2)).toBe("You have 1 credit. This needs 2.");
    expect(shortfallWords(0, 4)).toBe("You have 0 credits. This needs 4.");
  });

  it("gives no numbers when the balance would cover it and the instance still says no", () => {
    expect(shortfallWords(26, 2)).toBe("Your credits can’t pay for this right now.");
  });
});

describe("what a draft starts at", () => {
  const video = MEDIUMS.video;
  const mode = video.modes[0]!;

  it("starts a video at the person's shape and length", () => {
    expect(startingFrame("video", video, mode, { aspect: "9:16", durationSeconds: 10 })).toEqual({ aspect: "9:16", durationSeconds: 10 });
  });

  it("starts at the first the medium offers when the person has no defaults", () => {
    expect(startingFrame("video", video, mode, null)).toEqual({ aspect: "16:9", durationSeconds: 5 });
  });

  it("ignores a shape the medium doesn't list and a length the mode doesn't", () => {
    expect(startingFrame("video", { aspects: ["16:9", "1:1"] }, { durations: [5, 15] }, { aspect: "9:16", durationSeconds: 10 })).toEqual({ aspect: "16:9", durationSeconds: 5 });
    expect(startingFrame("video", { aspects: null }, {}, { aspect: "9:16", durationSeconds: 10 })).toEqual({ aspect: "16:9", durationSeconds: null });
  });

  it("leaves pictures and music as they start today", () => {
    const defaults = { aspect: "9:16", durationSeconds: 15 } as const;
    expect(startingFrame("image", MEDIUMS.image, MEDIUMS.image.modes[0]!, defaults).aspect).toBe(MEDIUMS.image.aspects?.[0]);
    expect(startingFrame("audio", MEDIUMS.audio, MEDIUMS.audio.modes[0]!, defaults).durationSeconds).toBe(MEDIUMS.audio.modes[0]!.durations?.[0] ?? null);
  });
});
