import { describe, expect, it } from "vitest";

import type { GenerationRequest } from "../types";
import { UnreadableAnswer, appProfile, runnerProfile } from "./profiles";

const envelope = (profile = "openai.images.v1", model = "black-forest-labs/FLUX.2-klein-4B") => JSON.stringify({ runner_contract: 1, model: { name: model, source: `hf:${model}` }, endpoints: { images: { profile } } });
const request: GenerationRequest = { kind: "image", app: "text-to-image", prompt: "A lighthouse at dusk", aspect: "16:9", duration_seconds: null, resolution: null };
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const answer = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

describe("openai.images.v1", () => {
  const profile = runnerProfile(envelope())!.profile;

  it("asks for one picture in the shape wanted, and nothing the profile refuses", () => {
    expect(profile.payload(request, "flux")).toEqual({ model: "flux", prompt: "A lighthouse at dusk", n: 1, size: "1280x720", response_format: "b64_json" });
    expect(profile.payload({ ...request, aspect: "1:1", negative_prompt: "people" }, "flux")).toMatchObject({ size: "1024x1024", negative_prompt: "people" });
  });

  it("reads the picture out of the answer", () => {
    const made = profile.read(answer({ created: 1, data: [{ b64_json: Buffer.from(PNG).toString("base64") }] }));
    expect(made.contentType).toBe("image/png");
    expect([...made.bytes]).toEqual([...PNG]);
  });

  it("refuses an answer with no picture, or with something that isn't one", () => {
    for (const bad of [answer({ data: [] }), answer({ error: { message: "no" } }), answer({ data: [{ b64_json: Buffer.from("<svg onload=alert(1)>").toString("base64") }] }), new TextEncoder().encode("<html>")]) {
      expect(() => profile.read(bad)).toThrow(UnreadableAnswer);
    }
  });
});

describe("what an app's runners declare", () => {
  it("is known when they all declare the same profile and model", () => {
    expect(appProfile("text-to-image", [{ metadata: envelope() }, { metadata: envelope() }])).toMatchObject({ model: "black-forest-labs/FLUX.2-klein-4B", profile: { id: "openai.images.v1" } });
  });

  it("is not guessed at when they differ, say nothing, or declare a profile this app doesn't speak", () => {
    expect(appProfile("text-to-image", [])).toBeNull();
    expect(appProfile("text-to-image", [{ metadata: null }])).toBeNull();
    expect(appProfile("text-to-image", [{ metadata: "not json" }])).toBeNull();
    expect(appProfile("text-to-image", [{ metadata: envelope("fal.flux-schnell.v1") }])).toBeNull();
    expect(appProfile("text-to-image", [{ metadata: envelope() }, { metadata: null }])).toBeNull();
    expect(appProfile("text-to-image", [{ metadata: envelope() }, { metadata: envelope("openai.images.v1", "other") }])).toBeNull();
  });
});
