import { clipRulesFor, isSessionApp, SESSION_APPS } from "@livepeer/config/session-apps";

/** What a video file is, read from the file itself. */
export interface Clip {
  seconds: number;
  /** As it is seen: a phone's upright video is stored on its side. */
  width: number;
  height: number;
  /** On average, which is all a phone's varying rate has. */
  fps: number;
}

/** Reads part of a file, first and last byte. */
export type ReadBytes = (start: number, end: number) => Promise<Uint8Array>;

/** The most of a file's own description that is read. A few hours of video come to less. */
const MOST_BYTES = 32 * 1024 * 1024;
/** The most parts looked at before the description is found. */
const MOST_PARTS = 64;

interface Box {
  type: string;
  /** Where what is in it starts, and where it ends. */
  from: number;
  to: number;
}

const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Reads a box's length and name at `at`. `limit` is where what holds it ends, which is also the end of one with no length. */
function boxAt(view: DataView, at: number, base: number, limit: number): Box | null {
  if (at + 8 > view.byteLength) return null;
  const short = view.getUint32(at);
  const type = String.fromCharCode(view.getUint8(at + 4), view.getUint8(at + 5), view.getUint8(at + 6), view.getUint8(at + 7));
  if (short === 1 && at + 16 > view.byteLength) return null;
  const size = short === 0 ? limit - base : short === 1 ? Number(view.getBigUint64(at + 8)) : short;
  const head = short === 1 ? 16 : 8;
  return size < head || base + size > limit ? null : { type, from: base + head, to: base + size };
}

function boxesIn(view: DataView, { from, to }: Pick<Box, "from" | "to">): Box[] {
  const found: Box[] = [];
  for (let at = from; at < to; ) {
    const box = boxAt(view, at, at, to);
    if (!box) break;
    found.push(box);
    at = box.to;
  }
  return found;
}

const inside = (view: DataView, box: Box | undefined, ...path: string[]): Box | undefined => path.reduce<Box | undefined>((held, type) => held && boxesIn(view, held).find((entry) => entry.type === type), box);

/** How many units a header counts to a second. Headers have a longer form for long files. */
const scaleOf = (view: DataView, box: Box): number => view.getUint32(box.from + (view.getUint8(box.from) === 1 ? 20 : 12));

/** The length a header gives, in seconds. */
function lengthOf(view: DataView, box: Box | undefined): number {
  if (!box) return 0;
  const long = view.getUint8(box.from) === 1;
  const scale = scaleOf(view, box);
  const length = long ? Number(view.getBigUint64(box.from + 24)) : view.getUint32(box.from + 16);
  return scale > 0 ? length / scale : 0;
}

function describe(moov: Uint8Array): Clip | null {
  const view = viewOf(moov);
  const all: Box = { type: "moov", from: 0, to: moov.byteLength };
  const track = boxesIn(view, all).filter(({ type }) => type === "trak").find((trak) => {
    const handler = inside(view, trak, "mdia", "hdlr");
    return handler && view.getUint32(handler.from + 8) === 0x76696465; // "vide"
  });
  const header = inside(view, track, "tkhd");
  const times = inside(view, track, "mdia", "minf", "stbl", "stts");
  const media = inside(view, track, "mdia", "mdhd");
  if (!header || !times || !media) return null;
  let frames = 0;
  let units = 0;
  for (let entry = 0; entry < view.getUint32(times.from + 4); entry += 1) {
    const count = view.getUint32(times.from + 8 + entry * 8);
    frames += count;
    units += count * view.getUint32(times.from + 12 + entry * 8);
  }
  const scale = scaleOf(view, media);
  const played = scale > 0 ? units / scale : 0;
  // The longest of what its headers say, sound included, and what its frames add up to: a header can be edited
  // to say less without changing how the video plays, and the price goes by this.
  const seconds = Math.max(played, lengthOf(view, media), lengthOf(view, inside(view, all, "mvhd")));
  const matrix = header.from + (view.getUint8(header.from) === 1 ? 52 : 40);
  const [wide, high] = [view.getUint32(matrix + 36) / 65536, view.getUint32(matrix + 40) / 65536];
  const turned = view.getInt32(matrix) === 0 && view.getInt32(matrix + 4) !== 0;
  if (!(played > 0 && frames > 0 && wide > 0 && high > 0)) return null;
  return { seconds: Math.round(seconds * 1000) / 1000, width: Math.round(turned ? high : wide), height: Math.round(turned ? wide : high), fps: Math.round((frames / played) * 100) / 100 };
}

/**
 * How long a video is, its size and its frame rate, from an MP4 or MOV file's own description. Only that part
 * is read, wherever in the file it is. Null for a file that doesn't say, as a WebM or one still being written.
 */
export async function measureClip(read: ReadBytes, size: number): Promise<Clip | null> {
  let at = 0;
  for (let part = 0; part < MOST_PARTS && at + 8 <= size; part += 1) {
    const head = await read(at, Math.min(at + 15, size - 1));
    const box = boxAt(viewOf(head), 0, at, size);
    if (!box) return null;
    if (box.type === "moov") {
      if (box.to - box.from > MOST_BYTES || box.to === box.from) return null;
      try {
        return describe(await read(box.from, box.to - 1));
      } catch (cause) {
        // It says it has more in it than it does.
        if (cause instanceof RangeError) return null;
        throw cause;
      }
    }
    at = box.to;
  }
  return null;
}

/** The nearest of the three shapes to a video's own. */
export function shapeOf({ width, height }: Pick<Clip, "width" | "height">): "16:9" | "9:16" | "1:1" {
  const ratio = width / height;
  return ratio > 1.25 ? "16:9" : ratio < 0.8 ? "9:16" : "1:1";
}

/** A length as people say it: "5 seconds", "5.1 seconds". */
export const secondsWords = (seconds: number): string => `${Math.round(seconds * 10) / 10} second${Math.round(seconds * 10) === 10 ? "" : "s"}`;

/** A length that misses a limit, never said as the limit itself: 15.04 seconds is "just over 15 seconds". */
const lengthBeside = (seconds: number, limit: number): string => (Math.round(seconds * 10) === limit * 10 ? `just ${seconds > limit ? "over" : "under"} ${secondsWords(limit)}` : secondsWords(seconds));

/** How near the least frame rate counts as it: film is often 23.976. */
const NEAR_FPS = 0.1;

/**
 * Why an app can't change a video, in words for whoever chose it, or null when it can. A model refuses one like
 * this only after it has been paid, so it is asked before anything starts. `clip` is null for a file nothing could be read of.
 */
export function clipProblem(app: string, clip: Clip | null, bytes = 0): string | null {
  const rules = clipRulesFor(app);
  if (!rules || !isSessionApp(app)) return null;
  const { name } = SESSION_APPS[app];
  if (!clip) return "We couldn’t read how long that video is, so it can’t be priced. Use an MP4 or MOV file.";
  const [least, most] = rules.seconds;
  if (clip.seconds < least) return `That video is ${lengthBeside(clip.seconds, least)} long. ${name} takes ${least} to ${most} seconds, so choose a longer one.`;
  if (clip.seconds > most) return `That video is ${lengthBeside(clip.seconds, most)} long. ${name} takes ${least} to ${most} seconds. Trim it, then add it again.`;
  if (rules.side && Math.min(clip.width, clip.height) < rules.side[0]) return `That video is ${clip.width} by ${clip.height} pixels, which is too small for ${name}. Each side has to be at least ${rules.side[0]}.`;
  if (rules.side && Math.max(clip.width, clip.height) > rules.side[1]) return `That video is ${clip.width} by ${clip.height} pixels, which is too large for ${name}. Export it at 4K or smaller, then add it again.`;
  if (rules.fps && (clip.fps < rules.fps[0] - NEAR_FPS || clip.fps > rules.fps[1] + NEAR_FPS)) return `That video has ${Math.round(clip.fps)} frames a second. ${name} takes ${rules.fps[0]} to ${rules.fps[1]}.`;
  if (rules.maxBytes && bytes > rules.maxBytes) return `That video is ${Math.ceil(bytes / 1024 / 1024)} MB. ${name} takes up to ${Math.floor(rules.maxBytes / 1024 / 1024)} MB. Export a smaller one, then add it again.`;
  return null;
}
