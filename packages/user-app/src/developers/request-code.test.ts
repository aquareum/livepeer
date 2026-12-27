import { describe, expect, it } from "vitest";

import { codeFor, pythonLiteral, speaksOpenAi } from "./request-code";

const origin = "https://video.example.com";
const call = { path: "/api/v1/run", body: { app: "chat", request: { prompt: "It's dawn", stream: false, seed: null } } };
const follow = { path: "/api/v1/generations", body: { kind: "image" }, follow: "/api/v1/generations" };

describe("a call written out to copy", () => {
  it("keeps an apostrophe in a prompt from ending the shell's quotes", () => {
    expect(codeFor("curl", call, { origin })).toContain(`It'\\''s dawn`);
  });

  it("writes Python's own words for true, false and nothing", () => {
    expect(pythonLiteral({ a: true, b: [false, null], c: {} })).toBe('{\n    "a": True,\n    "b": [\n        False,\n        None,\n    ],\n    "c": {},\n}');
    expect(codeFor("python", call, { origin })).not.toMatch(/\b(false|null)\b/);
  });

  it("reads the key from the environment unless it was just made", () => {
    for (const language of ["curl", "typescript", "python"] as const) {
      expect(codeFor(language, call, { origin })).toContain("API_KEY");
      const filled = codeFor(language, call, { origin, secret: "lpi_test" });
      expect(filled).toContain("Bearer lpi_test");
      expect(filled).not.toContain("API_KEY");
    }
  });

  it("asks again until it is made only for a call that starts the work", () => {
    for (const language of ["curl", "typescript", "python"] as const) {
      expect(codeFor(language, follow, { origin })).toContain(`${origin}/api/v1/generations/`);
      expect(codeFor(language, call, { origin })).not.toContain("generations");
    }
  });

  it("gives an app made for OpenAI its address, its key and a model, and only where it can make the call", () => {
    const image = { ...follow, body: { kind: "image", app: "text-to-image" } };
    expect(speaksOpenAi(image)).toBe(true);
    expect(speaksOpenAi(call)).toBe(false);
    expect(codeFor("openai", image, { origin, secret: "lpi_test" })).toBe(`OPENAI_BASE_URL=${origin}/api/v1\nOPENAI_API_KEY=lpi_test\n\n# Then use a model from here, such as:\n# text-to-image`);
  });
});
