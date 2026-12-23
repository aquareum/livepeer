import { describe, expect, it } from "vitest";

import { returnPath } from "./return-path";

const ORIGIN = "https://studio.example.test";

describe("where to go after signing in or out", () => {
  it.each([
    "/",
    "/studio",
    "/console/jobs?status=failed",
    "/studio/library#latest",
    "/join/operator/abc_123-x",
    "/connect/approve?redirect_uri=http%3A%2F%2Flocalhost%3A4000%2Fcallback&state=a%2Fb",
    "/sign-in?next=%2Fconsole",
  ])("keeps %s", (path) => {
    expect(returnPath(path)).toBe(path);
  });

  it.each([
    ["another site", "https://evil.example/x"],
    ["no scheme", "//evil.example/x"],
    ["a backslash", "/\\evil.example/x"],
    ["a backslash and a slash", "/\\/evil.example/x"],
    ["a tab", "/\t/evil.example/x"],
    ["a line break", "/\n/evil.example/x"],
    ["a tab and a backslash", "/\t\\evil.example/x"],
    ["a dot", "/.//evil.example/x"],
    ["two dots", "/studio/..//evil.example/x"],
    ["a dot written as a code", "/%2e//evil.example/x"],
    ["a script", "javascript:alert(1)"],
    ["a leading space", " //evil.example/x"],
    ["an address that can't be read", "//["],
    ["nothing", ""],
  ])("sends %s to the front door", (_, value) => {
    expect(returnPath(value)).toBe("/");
  });

  it.each([null, undefined, 7, ["/studio"]])("sends what isn't text to the front door (%s)", (value) => {
    expect(returnPath(value)).toBe("/");
  });

  it("stays on the instance however slashes, dots and unseen characters are combined", () => {
    const pieces = ["/", "\\", ".", "..", "\t", "\n", "\r", "%2f", "%5c", "%2e", "@", "evil.example"];
    for (const a of pieces) for (const b of pieces) for (const c of pieces) for (const d of pieces) {
      const path = returnPath(`/${a}${b}${c}${d}`);
      expect(new URL(path, ORIGIN).origin).toBe(ORIGIN);
      expect(returnPath(path)).toBe(path);
    }
  });
});
