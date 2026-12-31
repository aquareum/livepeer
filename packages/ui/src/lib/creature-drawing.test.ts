import { describe, expect, it } from "vitest";

import { PRESSED_MS, READY_MS, boxPose, creaturePath, poseAt, stillPose, type Mood } from "./creature-drawing";

const MOODS: Mood[] = ["rest", "read", "wait", "make", "long", "check", "ask", "ready", "fail"];

describe("the creature", () => {
  it("stands on its feet whatever it is doing", () => {
    for (const mood of MOODS) for (let time = 0; time < 7_000; time += 97) expect(creaturePath(poseAt(mood, time))).toContain("M0 10h2v2h-2zM5 10h2v2h-2zM10 10h2v2h-2zM15 10h2v2h-2z");
  });

  it("looks different in every expression, even when nothing moves", () => {
    expect(new Set(MOODS.map((mood) => creaturePath(stillPose(mood)))).size).toBe(MOODS.length);
  });

  it("shows a play button once when something is ready, then rests", () => {
    expect(poseAt("ready", 1_200).play).toBe(1);
    expect(poseAt("ready", READY_MS + 100).play).toBeUndefined();
  });

  it("follows the words on the box, and is itself again after a press", () => {
    expect(boxPose(1, 0, null).x).toBeLessThan(0);
    expect(boxPose(200, 0, null).x).toBe(1.5);
    expect(boxPose(0, 0, 1_000).play).toBe(1);
    expect(boxPose(0, 0, PRESSED_MS)).toMatchObject({ play: 0, lift: 0 });
  });
});
