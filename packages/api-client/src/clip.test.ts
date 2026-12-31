import { readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { clipProblem, measureClip, secondsWords, shapeOf, type Clip } from "./clip";

const HAPPYWAN = "storyboard/fal-happywan-edit";
const RECAST = "storyboard/fal-h3-max-recast";

const reading = (bytes: Uint8Array) => {
  const asked: number[] = [];
  return { asked, read: async (start: number, end: number) => (asked.push(end - start + 1), bytes.subarray(start, end + 1)) };
};
const measure = (bytes: Uint8Array) => measureClip(reading(bytes).read, bytes.byteLength);

const box = (type: string, ...inside: Uint8Array[]): Uint8Array => {
  const body = Buffer.concat(inside);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length + 8, 0);
  head.write(type, 4, "latin1");
  return Buffer.concat([head, body]);
};
const words = (...values: number[]): Uint8Array => {
  const bytes = Buffer.alloc(values.length * 4);
  values.forEach((value, index) => bytes.writeInt32BE(value | 0, index * 4));
  return bytes;
};
const ONE = 0x10000;
const UPRIGHT = [ONE, 0, 0, 0, ONE, 0, 0, 0, 0x40000000];
const ON_ITS_SIDE = [0, ONE, 0, -ONE, 0, 0, 0, 0, 0x40000000];

/** The least a video says of itself: one track, its size, how it is turned, and its frames. */
function moov({ turned = false, frames = 150, seconds = 5, movie = seconds, plays = seconds, handler = 0x76696465 }: { turned?: boolean; frames?: number; seconds?: number; movie?: number; plays?: number; handler?: number } = {}): Uint8Array {
  const track = box(
    "trak",
    box("tkhd", words(0, 0, 0, 1, 0, seconds * 1000, 0, 0, 0, 0, ...(turned ? ON_ITS_SIDE : UPRIGHT), 1920 * ONE, 1080 * ONE)),
    box("mdia", box("mdhd", words(0, 0, 0, 3000, seconds * 3000, 0)), box("hdlr", words(0, 0, handler, 0, 0, 0)), box("minf", box("stbl", box("stts", words(0, 1, frames, frames && (plays * 3000) / frames))))),
  );
  return box("moov", box("mvhd", words(0, 0, 0, 1000, movie * 1000)), track);
}
const FTYP = box("ftyp", Buffer.from("isom"), words(0));

describe("measuring a video from its own file", () => {
  it.each([
    ["fox.mp4", "16:9"],
    ["sailboat-tall.mp4", "9:16"],
    ["sailboat-square.mp4", "1:1"],
  ])("reads a real one: %s", async (name, shape) => {
    const clip = await measure(await readFile(path.join(import.meta.dirname, "../../../apps/web/public/samples", name)));
    expect(clip?.seconds).toBeGreaterThan(1);
    expect(clip?.fps).toBeGreaterThan(20);
    expect(shapeOf(clip as Clip)).toBe(shape);
  });

  it("reads only the description, though it comes after the pictures", async () => {
    const file = Buffer.concat([FTYP, box("mdat", new Uint8Array(500_000)), moov()]);
    const { asked, read } = reading(file);
    expect(await measureClip(read, file.length)).toEqual({ seconds: 5, width: 1920, height: 1080, fps: 30 });
    expect(asked.reduce((sum, count) => sum + count, 0)).toBeLessThan(1000);
  });

  it("gives a phone's upright video the size it is seen at", async () => {
    expect(await measure(Buffer.concat([FTYP, moov({ turned: true })]))).toMatchObject({ width: 1080, height: 1920 });
  });

  it("is as long as its longest track, so sound that runs on is counted", async () => {
    expect(await measure(moov({ movie: 6 }))).toMatchObject({ seconds: 6, fps: 30 });
  });

  it("goes by its frames when its headers have been edited to say it is shorter", async () => {
    const clip = await measure(moov({ seconds: 5, plays: 15, frames: 300 }));
    expect(clip).toMatchObject({ seconds: 15, fps: 20 });
    expect(clipProblem(RECAST, await measure(moov({ seconds: 5, plays: 20, frames: 500 })))).toContain("20 seconds long");
  });

  it("answers null for a file that doesn't say, and never throws on a broken one", async () => {
    const whole = moov();
    expect(await measure(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 1, 2, 3, 4]))).toBeNull(); // WebM
    expect(await measure(new Uint8Array())).toBeNull();
    expect(await measure(moov({ handler: 0x736f756e }))).toBeNull(); // sound alone
    expect(await measure(moov({ frames: 0 }))).toBeNull();
    expect(await measure(whole.subarray(0, 60))).toBeNull();
    // It counts more entries than it holds.
    const lying = Buffer.from(whole);
    lying.writeUInt32BE(0xffffffff, lying.indexOf("stts") + 8);
    expect(await measure(lying)).toBeNull();
    for (let at = 0; at < whole.length; at += 1) {
      const bent = Buffer.from(whole);
      bent[at] = 0xff;
      await expect(measure(bent)).resolves.not.toBeUndefined();
    }
  });
});

describe("whether a model can change a video", () => {
  const clip = (change: Partial<Clip> = {}): Clip => ({ seconds: 8, width: 1280, height: 720, fps: 30, ...change });

  it("takes one that fits, film's frame rate included", () => {
    expect(clipProblem(HAPPYWAN, clip(), 5_000_000)).toBeNull();
    expect(clipProblem(HAPPYWAN, clip({ fps: 23.98 }))).toBeNull();
    expect(clipProblem(RECAST, clip({ seconds: 15 }))).toBeNull();
    // An app that takes no video has nothing to say of one.
    expect(clipProblem("text-to-video", null)).toBeNull();
  });

  it("says what is wrong, and what to do", () => {
    expect(clipProblem(RECAST, clip({ seconds: 3.04 }))).toBe("That video is 3 seconds long. MiniMax H3 Recast takes 5 to 15 seconds, so choose a longer one.");
    expect(clipProblem(RECAST, clip({ seconds: 22.4 }))).toBe("That video is 22.4 seconds long. MiniMax H3 Recast takes 5 to 15 seconds. Trim it, then add it again.");
    expect(clipProblem(HAPPYWAN, clip({ width: 320, height: 180 }))).toContain("too small");
    expect(clipProblem(HAPPYWAN, clip({ width: 7680, height: 4320 }))).toContain("too large");
    expect(clipProblem(HAPPYWAN, clip({ fps: 15 }))).toContain("15 frames a second");
    expect(clipProblem(HAPPYWAN, clip(), 140 * 1024 * 1024)).toContain("140 MB");
    expect(clipProblem(HAPPYWAN, null)).toContain("MP4 or MOV");
  });

  it("never says a length is over a limit it rounds to", () => {
    expect(clipProblem(RECAST, clip({ seconds: 15.04 }))).toContain("That video is just over 15 seconds long.");
    expect(clipProblem(RECAST, clip({ seconds: 4.98 }))).toContain("That video is just under 5 seconds long.");
  });

  it("says one second as one", () => {
    expect([secondsWords(1), secondsWords(5.04), secondsWords(5.1)]).toEqual(["1 second", "5 seconds", "5.1 seconds"]);
  });
});
