/** What running a model gives back, as far as its name says. */
export type Makes = "video" | "image" | "audio" | "text" | "other";

/** In order: what reads media and reports back is named for the media it reads, so it is told apart first. */
const RULES: ReadonlyArray<[Makes, RegExp]> = [
  ["text", /-to-text$|-text$|understanding|transcription|translation|-metadata$|-asr$|-omni(-|$)|^ffprobe-/],
  ["audio", /-to-(speech|music|audio)$|^music$|-tts(-|$)|-loudnorm$/],
  ["video", /-to-video$|[a-z]2v(-|$)|^live-|-live$|-publish(-|$)|transcode|^ffmpeg-(?!extract-frame)|avatar/],
  ["image", /-to-image$|(^|-)flux(-|$)|^image-edit$|[a-z]2i(-|$)|-extract-frame$/],
];

/** A hosted language model is named by who serves it and which it is, as `blueclaw/chat/qwen3.8-27b`. */
const CHAT = /(^|\/)chat(\/|$)/;

/** Discovery gives an app's name and nothing about what it returns, so this is read from the name and is only ever for show. */
export function makes(app: string): Makes {
  if (CHAT.test(app)) return "text";
  const name = app.slice(app.lastIndexOf("/") + 1);
  return RULES.find(([, test]) => test.test(name))?.[0] ?? "other";
}

/** The groups a list of models is shown in, in this order. */
export const MODEL_GROUPS = ["Video", "Image", "Audio", "Text", "Processing", "Other"] as const;
export type ModelGroup = (typeof MODEL_GROUPS)[number];

/** Work on media by fixed rules, with nothing trained behind it: converting, cutting, joining, reading and delivering. */
const PROCESSING = /^ff(mpeg|probe)-|transcode|-(scale|trim|merge)-|-compose$|-loudnorm$|-images-to-video$|^live-delivery$|-publish(-|$)/;

const GROUP_OF: Readonly<Record<Makes, ModelGroup>> = { video: "Video", image: "Image", audio: "Audio", text: "Text", other: "Other" };

export function modelGroup(app: string): ModelGroup {
  return PROCESSING.test(app.slice(app.lastIndexOf("/") + 1)) ? "Processing" : GROUP_OF[makes(app)];
}

/** A list by group, each in the order it came, without the groups that have nothing in them. */
export function byModelGroup<T>(items: ReadonlyArray<T>, appOf: (item: T) => string): Array<{ group: ModelGroup; items: T[] }> {
  return MODEL_GROUPS.map((group) => ({ group, items: items.filter((item) => modelGroup(appOf(item)) === group) })).filter(({ items: found }) => found.length > 0);
}
