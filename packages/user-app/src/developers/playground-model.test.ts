import type { CatalogueModel } from "@livepeer/api-client/types";
import { describe, expect, it } from "vitest";

import { exampleCall } from "./key-models";
import { askedFor, playable } from "./playground-model";

const entry = (app: string, run: CatalogueModel["run"]) => ({ offering: { app }, kind: "", placement: "", price: null, run }) as CatalogueModel;
const request = { prompt: "A pier" };
const listed = [entry("chat", { makes: null, request }), entry("live-avatar", null), entry("text-to-image", { makes: "image", request }), entry("text-to-image", { makes: "image", request }), entry("text-to-video", { makes: "video", request })];

describe("what the playground offers", () => {
  it("has what a request runs, once each, starting on a video", () => {
    expect(playable(listed).map(({ app }) => app)).toEqual(["text-to-video", "text-to-image", "chat"]);
  });

  it("gives a new key the same one to start from, and nothing where nothing runs", () => {
    expect(exampleCall(playable(listed)[0]).call?.body).toMatchObject({ kind: "video", app: "text-to-video" });
    expect(exampleCall(undefined)).toEqual({ call: null, model: null });
  });

  it("asks for a picture or a video of the model chosen", () => {
    expect(askedFor("text-to-video", "video", { ...request, duration_seconds: 5 })).toMatchObject({ kind: "video", app: "text-to-video", prompt: "A pier", duration_seconds: 5 });
  });
});
