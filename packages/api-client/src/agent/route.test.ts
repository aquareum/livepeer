import { describe, expect, it } from "vitest";

import { completeRoute, parseRoute, routeAsText, routingMessages } from "./route";

const everything = { image: true, video: true, film: true, animate: true, watch: true };

describe("reading the model's decision", () => {
  it("reads the action from the first line and the text from the rest", () => {
    expect(parseRoute("image\nA lighthouse at dusk, low sun, 35mm")).toEqual({ action: "image", prompt: "A lighthouse at dusk, low sun, 35mm" });
    expect(parseRoute("video\nA fox crosses a frozen lake, slow tracking shot")).toEqual({ action: "video", prompt: "A fox crosses a frozen lake, slow tracking shot" });
    expect(parseRoute("reply\nA 9:16 frame suits a phone.\n\nUse 16:9 for a laptop.")).toEqual({ action: "reply", text: "A 9:16 frame suits a phone.\n\nUse 16:9 for a laptop." });
    expect(parseRoute("ask\nShould that be a picture or a video?")).toEqual({ action: "ask", text: "Should that be a picture or a video?" });
  });

  it("forgives how a model dresses the first line", () => {
    expect(parseRoute("**Video**\nA drone rises over a harbour")).toEqual({ action: "video", prompt: "A drone rises over a harbour" });
    expect(parseRoute("Action: film\nThree shots of a ceramic mug")).toEqual({ action: "film", prompt: "Three shots of a ceramic mug" });
    expect(parseRoute("IMAGE: a festival poster")).toEqual({ action: "image", prompt: "a festival poster" });
  });

  it("drops a model's thinking, finished or cut off", () => {
    expect(parseRoute("<think>They want a still.</think>\nimage\nA poster")).toEqual({ action: "image", prompt: "A poster" });
    expect(parseRoute("<think>They want")).toBeNull();
  });

  it("takes an answer that ignores the form as words, so a misread never makes anything", () => {
    expect(parseRoute("Sure! A good camera for travel is a small one.")).toEqual({ action: "reply", text: "Sure! A good camera for travel is a small one." });
    // Only the first word decides: a sentence that happens to mention a video is still talk.
    expect(parseRoute("You could shoot a video of it at dusk.")).toEqual({ action: "reply", text: "You could shoot a video of it at dusk." });
    expect(parseRoute("  \n")).toBeNull();
  });
});

describe("a choice with nothing under it", () => {
  const question = "Should that be a picture or a video?";

  it("asks the question for when it isn't clear what to make, when the model chose to ask without one", () => {
    const route = parseRoute("ask");
    expect(route).toEqual({ action: "ask", text: "" });
    expect(route && completeRoute(route, "A lighthouse at dusk", question)).toEqual({ action: "ask", text: question });
  });

  it("makes something from the person's own words, when the model chose to without a prompt", () => {
    const route = parseRoute("**Image**");
    expect(route && completeRoute(route, "A lighthouse at dusk", question)).toEqual({ action: "image", prompt: "A lighthouse at dusk" });
  });

  it("treats a bare reply as no answer, and leaves a written one as it is", () => {
    expect(parseRoute("reply")).toBeNull();
    expect(completeRoute({ action: "ask", text: "Which one?" }, "x", question)).toEqual({ action: "ask", text: "Which one?" });
    expect(completeRoute({ action: "video", prompt: "A drone shot" }, "x", question)).toEqual({ action: "video", prompt: "A drone shot" });
  });
});

describe("what the model is sent", () => {
  it("offers only what the instance can make", () => {
    const [system] = routingMessages([{ role: "user", content: "A lighthouse at dusk" }], { image: true, video: false, film: false, animate: false, watch: true });
    expect(system?.content).toContain("(reply, ask, image)");
    expect(system?.content).not.toContain("film:");
    expect(routingMessages([], everything)[0]?.content).toContain("(reply, ask, image, video, film)");
  });

  it("offers to animate only when there is a picture, and otherwise says how to add one", () => {
    const system = (can: typeof everything, picture: boolean) => routingMessages([{ role: "user", content: "Make it dance" }], can, [], picture)[0]?.content ?? "";
    expect(system(everything, true)).toContain("(reply, ask, image, video, animate, film)");
    expect(system(everything, false)).toContain("attach it with the plus button");
    expect(system({ ...everything, animate: false }, true)).toContain("a video can't start from a picture here right now");
    expect(parseRoute("animate\nIt dances")).toEqual({ action: "animate", prompt: "It dances" });
  });

  it("sends the end of the conversation, opening with the person, with long messages cut", () => {
    const history = Array.from({ length: 12 }, (_, index) => ({ role: index % 2 === 0 ? ("user" as const) : ("assistant" as const), content: index === 11 ? "x".repeat(2000) : `message ${index}` }));
    const sent = routingMessages(history, everything);
    expect(sent).toHaveLength(9);
    expect(sent[1]).toEqual({ role: "user", content: "message 4" });
    expect(sent.at(-1)?.content).toHaveLength(600);

    // An odd window would open on the assistant; the conversation is trimmed to start with the person.
    expect(routingMessages(history.slice(0, 11), everything)[1]).toEqual({ role: "user", content: "message 4" });
  });

  it("reads a settled turn back in the form the model answers in", () => {
    expect(routeAsText({ action: "image", prompt: "A poster" })).toBe("image\nA poster");
    expect(parseRoute(routeAsText({ action: "ask", text: "Which one?" }))).toEqual({ action: "ask", text: "Which one?" });
  });
});
