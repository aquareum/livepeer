import { describe, expect, it } from "vitest";

import { LOOKS_MAX, deskMessages, parseDeskRoute, type DeskLookup } from "./desk";

const jobs: DeskLookup = { name: "jobs", about: "what ran", doing: "Looking at the jobs", asked: /jobs/, run: async () => ({ title: "", detail: "", text: "", said: "" }) };
const desk = { lookups: [jobs], page: "Jobs", places: ["Funding: add money."] };
const can = { image: true, video: true };
const looked = (count: number) => Array.from({ length: count }, () => ({ name: "jobs", words: "failed", text: "3 failed." }));
const system = (count: number) => deskMessages([{ role: "user", content: "Why did jobs fail?" }], desk, can, looked(count))[0]?.content ?? "";

describe("the console chat's protocol", () => {
  it("reads a lookup with its words, and drops one that isn't on the list", () => {
    expect(parseDeskRoute("look\njobs failed today", [jobs])).toEqual({ action: "look", name: "jobs", words: "failed today" });
    expect(parseDeskRoute("Look: Jobs, waiting", [jobs])).toMatchObject({ action: "look", name: "jobs" });
    expect(parseDeskRoute("look\nwallet", [jobs])).toBeNull();
    expect(parseDeskRoute("reply\nAll is well.", [jobs])).toMatchObject({ action: "reply", text: "All is well." });
  });

  it("offers to make something only before anything has been read", () => {
    expect(system(0)).toContain("(reply, ask, look, image, video)");
    expect(system(1)).toContain("(reply, ask, look)");
    expect(system(LOOKS_MAX)).toContain("(reply, ask)");
  });

  it("gives back what was read as facts, and names the page it is beside", () => {
    const messages = deskMessages([{ role: "user", content: "Why?" }], desk, can, looked(1));
    expect(messages.slice(-2)).toEqual([{ role: "assistant", content: "look\njobs failed" }, { role: "user", content: "Facts from jobs:\n3 failed." }]);
    expect(messages[0]?.content).toContain("looking at the Jobs page");
  });

  it("clips a long fact, so what is asked still fits", () => {
    const long = deskMessages([{ role: "user", content: "Why?" }], desk, can, [{ name: "jobs", words: "", text: "x".repeat(9000) }]);
    expect(long.at(-1)?.content.length).toBeLessThan(1900);
  });
});
