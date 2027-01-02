import { describe, expect, it } from "vitest";

import { limitFrom } from "./limit";
import { confirmedHref, errandIn, isOurs, needsPerson, returnTo, signInHref } from "./paths";

describe("Studio's addresses", () => {
  it("tells its own pages from the instance's", () => {
    for (const ours of ["/studio", "/studio/create/video?prompt=x", "/studio?with=lumen"]) expect(isOurs(ours), ours).toBe(true);
    for (const theirs of ["/", "/console", "/developers", "/studios", "https://elsewhere.example/studio", "//studio"]) expect(isOurs(theirs), theirs).toBe(false);
  });

  it("goes back after signing in only to a page here", () => {
    expect(returnTo("/studio/create/video?prompt=a%20pier")).toBe("/studio/create/video?prompt=a%20pier");
    for (const away of ["//elsewhere.example", "https://elsewhere.example/studio", "/console", "/studio//elsewhere.example", "/studio/\\elsewhere.example", undefined, null, 4]) expect(returnTo(away), String(away)).toBe("/studio");
    expect(returnTo(new URL(signInHref("/studio/chat/a b"), "https://x.example").searchParams.get("next"))).toBe("/studio");
    expect(signInHref("/studio?with=lumen")).toBe("/studio/sign-in?next=%2Fstudio%3Fwith%3Dlumen");
  });

  it("lets a guest look around, and asks for a person where there is something of theirs", () => {
    for (const open of ["/studio", "/studio/create", "/studio/create/live", "/studio/characters", "/studio/characters/lumen", "/studio/library", "/studio/connect", "/studio/api", "/studio/api/playground", "/studio/api/models", "/studio/api/models/blueclaw/chat/qwen3.8-27b", "/studio/sign-in", "/studio/callback", "/studio/signed-out", "/studio/ended"]) expect(needsPerson(open), open).toBe(false);
    for (const theirs of ["/studio/chat/c1", "/studio/settings", "/studio/settings/plan", "/studio/characters/new", "/studio/characters/lumen/edit", "/studio/characters/lumen/call", "/studio/join/inv_1", "/studio/confirm", "/studio/confirm/done", "/studio/api/elsewhere"]) expect(needsPerson(theirs), theirs).toBe(true);
  });
});

describe("coming back from confirming it is you", () => {
  it("opens the key they were after, and takes nothing else from the address", () => {
    expect(confirmedHref({ for: "new" })).toBe("/studio/api?key=new");
    expect(confirmedHref({ notice: "failed" })).toBe("/studio/api?notice=failed");
    expect([errandIn("new"), errandIn("key_a-1"), errandIn("a b"), errandIn("../x"), errandIn(["new"]), errandIn(null)]).toEqual(["new", "key_a-1", null, null, null, null]);
  });
});

describe("an agent's limit, as typed", () => {
  it("is read in what the page showed: dollars, or credits", () => {
    const rate = { credits_per_usd: 100 };
    expect(["", " 500 ", "5.50", "0", "lots"].map((typed) => limitFrom(typed, true, rate))).toEqual([null, 500, undefined, undefined, undefined]);
    expect(["", "5.50", "5.505", "-1"].map((typed) => limitFrom(typed, false, rate))).toEqual([null, 550, undefined, undefined]);
    // A page from before this says neither, so its amount is refused and not guessed at.
    expect(limitFrom("5", undefined as unknown as boolean, rate)).toBeUndefined();
  });
});
