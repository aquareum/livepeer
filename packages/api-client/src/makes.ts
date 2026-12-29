import { SESSION_APPS, isSessionApp, modelOf } from "@livepeer/config/session-apps";

import type { Offering } from "./types";

export { modelOf };

/** What running a model gives back, as far as its name says. */
export type Makes = "video" | "image" | "audio" | "text" | "other";

const lastPart = (app: string): string => app.slice(app.lastIndexOf("/") + 1);

/** In order: what reads media and reports back is named for the media it reads, so it is told apart first. */
const RULES: ReadonlyArray<[Makes, RegExp]> = [
  ["text", /-to-text$|-text$|understanding|transcription|translation|-metadata$|-asr$|-omni(-|$)|^ffprobe-/],
  ["audio", /-to-(speech|music|audio)$|^music$|-tts(-|$)|-loudnorm$/],
  ["video", /-to-video$|[a-z]2v(-|$)|^live-|-live$|-publish(-|$)|transcode|^ffmpeg-(?!extract-frame)|avatar/],
  ["image", /-to-image$|(^|-)flux(-|$)|-edit$|[a-z]2i(-|$)|-extract-frame$/],
];

/** A hosted language model is named by who serves it and which it is, as `blueclaw/chat/qwen3.8-27b`. */
const CHAT = /(^|\/)chat(\/|$)/;

/** Discovery gives an app's name and nothing about what it returns, so this is read from the name and is only ever for show. */
export function makes(app: string): Makes {
  if (CHAT.test(app)) return "text";
  const name = lastPart(modelOf(app));
  return RULES.find(([, test]) => test.test(name))?.[0] ?? "other";
}

/** The groups a list of models is shown in, in this order. */
export const MODEL_GROUPS = ["Video", "Image", "Audio", "Text", "Processing", "Other"] as const;
export type ModelGroup = (typeof MODEL_GROUPS)[number];

/** Work on media by fixed rules, with nothing trained behind it: converting, cutting, joining, reading and delivering. */
const PROCESSING = /^ff(mpeg|probe)-|transcode|-(scale|trim|merge)-|-compose$|-loudnorm$|-images-to-video$|^live-delivery$|-publish(-|$)/;

const GROUP_OF: Readonly<Record<Makes, ModelGroup>> = { video: "Video", image: "Image", audio: "Audio", text: "Text", other: "Other" };

export function modelGroup(app: string): ModelGroup {
  return PROCESSING.test(lastPart(modelOf(app))) ? "Processing" : GROUP_OF[makes(app)];
}

/** A list by group, each in the order it came, without the groups that have nothing in them. */
export function byModelGroup<T>(items: ReadonlyArray<T>, appOf: (item: T) => string): Array<{ group: ModelGroup; items: T[] }> {
  return MODEL_GROUPS.map((group) => ({ group, items: items.filter((item) => modelGroup(appOf(item)) === group) })).filter(({ items: found }) => found.length > 0);
}

/** How a hosted model's name ends, by what it takes and gives back. */
const TAKES: ReadonlyArray<[RegExp, string]> = [
  [/-t2v$/, " text to video"],
  [/-i2v$/, " image to video"],
  [/-ref2v$/, " references to video"],
  [/-t2i$/, " text to image"],
  [/-tts$/, " text to speech"],
];

/** What each hosted model that shares its name with another does, in words. Named alone, nobody could tell the two apart. */
const SAME_NAME: ReadonlyMap<string, string> = new Map(
  Object.entries(SESSION_APPS).flatMap(([app, { name, serves }]) => (Object.values(SESSION_APPS).filter((other) => other.name === name).length > 1 ? [[app, serves.replaceAll("-", " ")] as const] : [])),
);

/** The model's own name, without the size it is sold in. One that works from words and one that works from a picture may share it. */
export function modelName(app: string): string {
  const model = modelOf(app);
  if (isSessionApp(model)) return SESSION_APPS[model].name;
  const name = lastPart(model).replace(/^fal-/, "");
  const words = TAKES.reduce((text, [end, said]) => text.replace(end, said), name).replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** An app's name in words, told apart from any other, without the size it is sold in: "storyboard/fal-kling-o3-t2v--720p5s" → "Kling o3 text to video". */
export const modelWords = (app: string): string => [modelName(app), SAME_NAME.get(modelOf(app))].filter(Boolean).join(" ");

/** The size an app is sold in, in words: "720p, 5 seconds". Null for one that isn't a size of a model. One that isn't understood is given as it is. */
export function sizeWords(app: string): string | null {
  const size = app.slice(modelOf(app).length + 2);
  if (!size) return null;
  const picture = /^(\d+)mp$/.exec(size);
  if (picture) return picture[1] === "1" ? "1 megapixel" : `${picture[1]} megapixels`;
  const video = /^(\d+p)?(?:(\d+)s)?$/.exec(size);
  const seconds = video?.[2] ? (video[2] === "1" ? "1 second" : `${video[2]} seconds`) : null;
  return video ? [video[1], seconds].filter(Boolean).join(", ") : size;
}

/** A model in a list, with everything the network lists it as: one entry, or one for each size it is sold in. */
export interface ModelEntry<T> {
  /** The model's own name, which what is set for it is kept under. */
  model: string;
  /** Tells apart a model priced both by the run and by time, which is two entries. */
  key: string;
  group: ModelGroup;
  /** Cheapest first when sold by size. */
  items: [T, ...T[]];
}

/** A list with each model in it once, by group and then in the order it came. */
export function byModel<T>(items: ReadonlyArray<T>, offeringOf: (item: T) => Pick<Offering, "app" | "rate_low">): Array<ModelEntry<T>> {
  const found = new Map<string, ModelEntry<T>>();
  for (const item of items) {
    const { app, rate_low: rate } = offeringOf(item);
    const model = modelOf(app);
    const key = `${model}:${rate?.unit ?? ""}`;
    const entry = found.get(key);
    if (entry) entry.items.push(item);
    else found.set(key, { model, key, group: modelGroup(model), items: [item] });
  }
  const price = (item: T) => Number(offeringOf(item).rate_low?.price_usd ?? Number.POSITIVE_INFINITY);
  for (const entry of found.values()) entry.items.sort((a, b) => price(a) - price(b) || 0);
  return byModelGroup([...found.values()], ({ model }) => model).flatMap((group) => group.items);
}

/** Whether a model is what was typed: every word is somewhere in its name, its id or `also`. */
export function modelMatches(entry: Pick<ModelEntry<unknown>, "model" | "group">, query: string, also = ""): boolean {
  const text = `${entry.model} ${modelWords(entry.model)} ${entry.group} ${also}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

/** The groups in a list as tabs, each with how many of `shown` are in it. A group keeps its tab when a search leaves it empty. */
export function modelTabs(all: ReadonlyArray<Pick<ModelEntry<unknown>, "group">>, shown: ReadonlyArray<Pick<ModelEntry<unknown>, "group">>): Array<{ value: ModelGroup | "All"; label: string }> {
  const groups = MODEL_GROUPS.filter((group) => all.some((entry) => entry.group === group));
  return [{ value: "All", label: `All ${shown.length}` }, ...groups.map((group) => ({ value: group, label: `${group} ${shown.filter((entry) => entry.group === group).length}` }))];
}
