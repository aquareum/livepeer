import { describe, expect, it } from "vitest";

import { STUDIO_STAGE, backdropOf } from "./brand";

const home = { background_video: null, background_poster: "https://x.test/home/aurora-sky.webp", background_image: "https://x.test/home/aurora.webp", aurora: true };

describe("what is behind Home", () => {
  it("counts the sky every instance came with as nothing", () => {
    expect(backdropOf(home)).toEqual(STUDIO_STAGE);
  });
  it("keeps what an owner chose, a sky of their own included", () => {
    expect(backdropOf({ ...home, background_image: "https://x.test/mine.webp" })).toMatchObject({ image: "https://x.test/mine.webp", aurora: true });
    expect(backdropOf({ ...home, background_video: "https://x.test/film.mp4" })).toMatchObject({ video: "https://x.test/film.mp4" });
  });
});
