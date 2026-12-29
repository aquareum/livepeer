import { describe, expect, it } from "vitest";

import { LOOKS_MAX, changeFromWords, deskMessages, lookFromWords, parseDeskRoute, type DeskLookup } from "./desk";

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

  it("reads a lookup whose \"look\" was left out, and never a sentence as one", () => {
    expect(parseDeskRoute("jobs\nfailed week all", [jobs])).toEqual({ action: "look", name: "jobs", words: "failed week all" });
    expect(parseDeskRoute("jobs failed week", [jobs])).toEqual({ action: "look", name: "jobs", words: "failed week" });
    expect(parseDeskRoute("reply\njobs failed week", [jobs])).toMatchObject({ action: "look", name: "jobs" });
    expect(parseDeskRoute("look\njobs\nfailed week", [jobs])).toEqual({ action: "look", name: "jobs", words: "failed week" });
    expect(parseDeskRoute("reply\nJobs failed this week.", [jobs])).toMatchObject({ action: "reply", text: "Jobs failed this week." });
  });

  it("finds the lookup the person's own words ask for, and reads a short answer with what they asked before it", () => {
    const from = (...said: string[]) => lookFromWords(said.map((content, at) => ({ role: at % 2 ? "assistant" : "user", content }) as const), [jobs]);
    expect(from("Why did jobs fail this week?")).toMatchObject({ name: "jobs", words: "Why did jobs fail this week?" });
    expect(from("Why did jobs fail this week?", "ask\nWhich person or model?", "All")).toMatchObject({ name: "jobs", words: "Why did jobs fail this week? All" });
    expect(from("Why did jobs fail?", "reply\nThree timed out.", "Thanks")).toBeNull();
    expect(from("Make a video of people at their jobs")).toBeNull();
    expect(from("Cancel the jobs")).toBeNull();
    expect(from("Where do I see jobs?")).toBeNull();
    expect(lookFromWords([{ role: "user", content: "Good, jobs look fine" }], [jobs], true)).toBeNull();
  });

  it("reads a change with what it is made to, and never one that isn't on the list", () => {
    expect(parseDeskRoute("change\nswitch_model_off Text to video", [jobs])).toEqual({ action: "change", change: "switch_model_off", words: "Text to video" });
    expect(parseDeskRoute("change\nadd_credit\n$5 Priya", [jobs])).toMatchObject({ change: "add_credit", words: "$5 Priya" });
    expect(parseDeskRoute("suspend_account Priya", [jobs])).toMatchObject({ change: "suspend_account" });
    expect(parseDeskRoute("change\nrestart_server now", [jobs])).toBeNull();
    expect(parseDeskRoute("change\nset_role Priya owner", [jobs])).toBeNull();
  });

  it("finds the change the person's own words ask for, and takes no question for one", () => {
    const from = (...said: string[]) => changeFromWords(said.map((content, at) => ({ role: at % 2 ? "assistant" : "user", content }) as const));
    for (const [words, change] of [["Switch off Text to video", "switch_model_off"], ["Can you turn the upscaler back on?", "switch_model_on"], ["please suspend Priya", "suspend_account"], ["Unsuspend Priya", "resume_account"], ["Give Priya $5", "add_credit"], ["Set the markup on Lucy to 1.4", "set_markup"], ["Cancel Priya's job", "cancel_job"]] as const) expect(from(words)?.change, words).toBe(change);
    expect(from("Add credit to Priya", "ask\nHow many dollars should I add to Priya?", "$5")).toEqual({ change: "add_credit", words: "Add credit to Priya $5" });
    for (const words of ["How do I switch off a model?", "Why is Text to video off?", "Who is suspended?", "Add a teammate", "Cancel my plan", "Make a video of a man turning a light off", "Did you suspend Priya?"]) expect(from(words), words).toBeNull();
  });

  it("offers to make something only before anything has been read", () => {
    expect(system(0)).toContain("(reply, ask, look, change, image, video)");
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
