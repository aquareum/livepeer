import { describe, expect, it } from "vitest";

import { withOpenableMedia } from "./media";

describe("what an agent is given to open", () => {
  it("makes a file's address whole wherever it sits, and leaves everything else", () => {
    const answer = { video: "/api/media/med_1", image: null, pictures: [{ url: "/api/media/med_2" }], prompt: "See /api/media/med_3", progress: 0.5 };
    expect(withOpenableMedia(answer, "https://video.example.com")).toEqual({ ...answer, video: "https://video.example.com/api/media/med_1", pictures: [{ url: "https://video.example.com/api/media/med_2" }] });
  });
});
