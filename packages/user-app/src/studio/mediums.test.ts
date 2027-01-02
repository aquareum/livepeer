import type { GenerationRequest, Offering } from "@livepeer/api-client/types";
import { describe, expect, it } from "vitest";

import { MEDIUMS, choicesFor, describeStudio, inputAppFor, inputsOn, offeringsFor, onModel, shortfallWords, slotsFor, startingFrame, studioModes, withdrawnModes, type ModeSpec, type SlotInput } from "./mediums";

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

  it("starts from a picture only once there is one, and leaves out what a model doesn't take", () => {
    const session = (app: string): Offering => ({ app, modes: ["persistent"] }) as unknown as Offering;
    const T2V = "storyboard/fal-kling-45-t2v";
    const I2V = "storyboard/fal-grok-imagine-lite-i2v";
    const EDIT = "storyboard/fal-kontext-edit";
    const listed = [offering("text-to-video"), ...[I2V, T2V, EDIT].map(session)];
    const [frames, references] = MEDIUMS.video.modes as [ModeSpec, ModeSpec];
    expect(choicesFor(frames, listed, false).map(({ app }) => app)).toEqual([T2V, "text-to-video"]);
    expect(choicesFor(frames, listed, true).map(({ app }) => app)).toEqual([I2V]);
    // It has no last frame, and can't start without its first.
    expect(slotsFor(frames, listed, T2V)).toMatchObject([{ role: "first_frame" }]);
    expect(slotsFor(frames, listed, T2V)[0]?.required).toBeUndefined();
    expect(slotsFor(frames, listed, I2V)).toMatchObject([{ role: "first_frame", required: true }]);
    // It follows no references, so it isn't what References runs on.
    expect(offeringsFor(references, listed)).toEqual([]);
    expect(describeStudio(listed).flatMap(({ modes }) => modes).filter(({ value }) => ["frames", "edit"].includes(value)).map(({ app, input_app, inputs }) => [app, input_app, inputs.map(({ role }) => role)])).toEqual([
      [T2V, I2V, ["first_frame"]],
      ["video-to-video", null, ["source", "reference"]],
      [EDIT, null, ["source"]],
    ]);
  });

  it("changes a video on the model that fits: anything by words, a person by a photo", () => {
    const session = (app: string): Offering => ({ app, modes: ["persistent"] }) as unknown as Offering;
    const [HAPPYWAN, RECAST] = ["storyboard/fal-happywan-edit", "storyboard/fal-h3-max-recast"] as const;
    const listed = [session(RECAST), session(HAPPYWAN)];
    const edit = MEDIUMS.video.modes.find(({ value }) => value === "edit") as ModeSpec;
    expect(slotsFor(edit, listed, HAPPYWAN).map(({ label, required }) => [label, required ?? false])).toEqual([["Video", true], ["Guide image", false]]);
    expect(slotsFor(edit, listed, RECAST).map(({ label, required }) => [label, required ?? false])).toEqual([["Video", true], ["New person", true], ["Second person", false]]);
    // One person has no place for a second photo, and two need both.
    expect(slotsFor(edit, listed, RECAST, 1).map(({ label }) => label)).toEqual(["Video", "New person"]);
    expect(slotsFor(edit, listed, RECAST, 2).map(({ label, required }) => [label, required])).toEqual([["Video", true], ["1st person", true], ["2nd person", true]]);
    expect(slotsFor(edit, listed, HAPPYWAN, 2).map(({ label }) => label)).toEqual(["Video", "Guide image"]);
    // Each prompt to try is told from the others by its words.
    const words = (edit.starters ?? []).map((starter) => starter.words);
    expect(new Set(words).size).toBe(words.length);
    expect(edit.starters?.map(({ people }) => people)).toEqual([1, 2, 1, undefined, undefined]);
    // A new person's photo isn't a guide to restyle by.
    const [clip, face] = ["clip", "face"].map((id) => ({ id, title: id, image: null })) as [SlotInput, SlotInput];
    const slots = slotsFor(edit, listed, RECAST, 1);
    expect(inputsOn([clip, face], slots, RECAST, HAPPYWAN)).toEqual([clip, null]);
    expect(inputsOn([clip, face], slots, RECAST, RECAST)).toEqual([clip, face]);
    const described = describeStudio(listed).flatMap(({ modes }) => modes).find(({ value }) => value === "edit");
    expect(described).toMatchObject({ app: HAPPYWAN, durations: null });
    expect(described?.models.map(({ app, clip_seconds }) => [app, clip_seconds])).toEqual([[HAPPYWAN, { min: 2, max: 15 }], [RECAST, { min: 5, max: 15 }]]);
    // What it makes is as long as the video, so a length carried over from another model goes.
    expect(onModel({ kind: "video", app: "text-to-video", prompt: "", aspect: "16:9", duration_seconds: 10, resolution: "720p" }, HAPPYWAN)).toMatchObject({ app: HAPPYWAN, duration_seconds: null, resolution: "720p" });
  });

  it("asks for both frames on a model that joins two pictures", () => {
    const TURN = "storyboard/fal-pixverse-transition";
    const frames = MEDIUMS.video.modes[0] as ModeSpec;
    expect(slotsFor(frames, [{ app: TURN, modes: ["persistent"] } as unknown as Offering], TURN)).toMatchObject([{ role: "first_frame", required: true }, { role: "last_frame", required: true }]);
  });

  it("doesn't turn to a model that needs two pictures when one is added, unless it is the only one", () => {
    const TURN = "storyboard/fal-pixverse-transition";
    const frames = MEDIUMS.video.modes[0] as ModeSpec;
    const turn = { app: TURN, modes: ["persistent"] } as unknown as Offering;
    expect(inputAppFor(frames, [turn, offering("image-to-video")])).toBe("image-to-video");
    expect(inputAppFor(frames, [turn])).toBe(TURN);
  });

  it("gives a draft another model's usual size, unless someone chose one that model makes too", () => {
    const draft = { kind: "video", app: "storyboard/fal-ray-32-t2v", resolution: "720p", duration_seconds: 5 } as GenerationRequest;
    expect(onModel(draft, "storyboard/fal-pixverse-v7-t2v").resolution).toBe("720p");
    expect(onModel({ ...draft, resolution: "1080p" }, "storyboard/fal-pixverse-v7-t2v").resolution).toBe("1080p");
    expect(onModel({ ...draft, app: "storyboard/fal-pixverse-v7-t2v", resolution: "480p" }, "storyboard/fal-kling-45-t2v").resolution).toBe("480p");
    // Nor a length: Ray makes 5 seconds and MiniMax up to 10.
    expect(onModel({ ...draft, app: "storyboard/fal-kling-45-t2v", duration_seconds: 15 }, "storyboard/fal-minimax-h3-t2v").duration_seconds).toBe(10);
    expect(onModel({ ...draft, app: "storyboard/fal-kling-45-t2v", duration_seconds: 10 }, "storyboard/fal-ray-32-t2v").duration_seconds).toBe(5);
    // Veo makes 4, 6 or 8 seconds, and no square.
    expect(onModel({ ...draft, aspect: "1:1", duration_seconds: 10 }, "storyboard/fal-veo-t2v")).toMatchObject({ aspect: "16:9", duration_seconds: 8 });
    expect(onModel(draft, "storyboard/fal-seedance-26-t2v").duration_seconds).toBe(4);
    expect(onModel(draft, "storyboard/fal-kling-45-t2v").resolution).toBe("1080p");
    expect(onModel({ ...draft, resolution: null }, "storyboard/fal-kling-45-t2v").resolution).toBeNull();
  });

  it("lists the best video model first, then the rest in the network's order", () => {
    const session = (app: string): Offering => ({ app, modes: ["persistent"] }) as unknown as Offering;
    const best = ["kling-45", "muse-video-2", "seedance-26", "pixverse-v7", "happywan", "minimax-h3", "ray-32", "grok-imagine-video", "veo", "wan-22-5b"].map((name) => `storyboard/fal-${name}-t2v`);
    const listed = [offering("text-to-video"), ...best.toReversed().map(session)];
    const frames = MEDIUMS.video.modes.find((mode) => mode.value === "frames")!;
    expect(offeringsFor(frames, listed).map((entry) => entry.app)).toEqual([...best, "text-to-video"]);
    expect(describeStudio(listed)[0]?.modes[0]).toMatchObject({ app: "storyboard/fal-kling-45-t2v" });
  });

  it("leaves an outclassed model out while anything else does its work", () => {
    const session = (app: string): Offering => ({ app, modes: ["persistent"] }) as unknown as Offering;
    const [LITE, FROM_PICTURE, KLING] = ["storyboard/fal-grok-imagine-lite-t2v", "storyboard/fal-grok-imagine-lite-i2v", "storyboard/fal-kling-45-t2v"] as const;
    const frames = MEDIUMS.video.modes.find((mode) => mode.value === "frames")!;
    const listed = (...apps: string[]) => offeringsFor(frames, apps.map(session)).map(({ app }) => app);
    expect(listed(LITE, FROM_PICTURE, KLING)).toEqual([KLING, FROM_PICTURE]);
    expect(listed(LITE, FROM_PICTURE)).toEqual([LITE, FROM_PICTURE]);
    // Another that starts from one picture takes its place. One that needs the last frame too doesn't.
    expect(listed(FROM_PICTURE, "storyboard/fal-kling-45-i2v")).toEqual(["storyboard/fal-kling-45-i2v"]);
    expect(listed(FROM_PICTURE, "storyboard/fal-pixverse-transition")).toEqual([FROM_PICTURE, "storyboard/fal-pixverse-transition"]);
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
    expect(shortfallWords(26, 30)).toBe("You have $0.26. This needs $0.30.");
    expect(shortfallWords(1, 2)).toBe("You have $0.01. This needs $0.02.");
    expect(shortfallWords(0, 4)).toBe("You have $0.00. This needs $0.04.");
    expect(shortfallWords(26, 30, { ownerPays: false, inCredits: true, creditsPerUsd: 100, usageInAdmin: false })).toBe("You have 26 credits. This needs 30.");
  });

  it("gives no numbers when the balance would cover it and the instance still says no", () => {
    expect(shortfallWords(26, 2)).toBe("Your balance can’t pay for this right now.");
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
