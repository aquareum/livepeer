/** The sizes a video can be asked for in, by its lines. */
export const VIDEO_RESOLUTIONS = ["480p", "540p", "720p", "1080p"] as const;
export type VideoShape = "16:9" | "9:16" | "1:1";
export type VideoResolution = (typeof VIDEO_RESOLUTIONS)[number];

interface Listed {
  serves: "text-to-image" | "text-to-video" | "image-edit" | "image-to-video";
  name: string;
  takes?: ReadonlyArray<"source" | "first_frame" | "last_frame">;
  /** The sizes a video model makes, smallest first, where they aren't 720p and 1080p. */
  resolutions?: readonly [VideoResolution, ...VideoResolution[]];
  /** The lengths to choose from, in seconds, the usual one first, where they aren't the usual ones up to 15. */
  lengths?: readonly [number, ...number[]];
  /** The shapes a video model makes, where it doesn't make all three. */
  shapes?: readonly [VideoShape, ...VideoShape[]];
}

/**
 * Hosted model endpoints that an orchestrator serves only as sessions, and that this app knows how to ask
 * (docs/generation.md, section 17). Each serves a capability, so it is offered wherever that capability is,
 * under its model's name. An app stays listed only if a paid session confirms how it is asked and
 * that it answers. Where several serve a
 * capability, the chat agent uses the first. `takes` is what one is given beside the words, where it is less
 * than its capability takes, and it can't run without them.
 */
export const SESSION_APPS = {
  "storyboard/fal-flux-schnell": { serves: "text-to-image", name: "FLUX schnell" },
  "storyboard/fal-ray-32-t2v": { serves: "text-to-video", name: "Luma Ray 3.2", lengths: [5] },
  "storyboard/fal-wan-22-5b-t2v": { serves: "text-to-video", name: "Wan 2.2", resolutions: ["720p"], lengths: [5] },
  "storyboard/fal-grok-imagine-video-t2v": { serves: "text-to-video", name: "Grok Imagine" },
  "storyboard/fal-grok-imagine-lite-t2v": { serves: "text-to-video", name: "Grok Imagine Lite" },
  "storyboard/fal-minimax-h3-t2v": { serves: "text-to-video", name: "MiniMax H3", resolutions: ["720p"], lengths: [5, 10] },
  "storyboard/fal-kling-45-t2v": { serves: "text-to-video", name: "Kling 4.5", resolutions: ["480p", "1080p"] },
  "storyboard/fal-pixverse-v7-t2v": { serves: "text-to-video", name: "Pixverse 7", resolutions: ["480p", "720p", "1080p"] },
  "storyboard/fal-veo-t2v": { serves: "text-to-video", name: "Veo 3.1 Fast", lengths: [4, 6, 8], shapes: ["16:9", "9:16"] },
  // Sold for 4, 7, 9, 12 seconds and up, so a length between two is charged as the longer.
  "storyboard/fal-seedance-26-t2v": { serves: "text-to-video", name: "Seedance 2.6", resolutions: ["720p"], lengths: [4, 7, 12] },
  "storyboard/fal-kontext-edit": { serves: "image-edit", name: "FLUX Kontext", takes: ["source"] },
  "storyboard/fal-grok-imagine-lite-i2v": { serves: "image-to-video", name: "Grok Imagine Lite", takes: ["first_frame"] },
  "storyboard/fal-ray-32-i2v": { serves: "image-to-video", name: "Luma Ray 3.2", takes: ["first_frame"], lengths: [5] },
  "storyboard/fal-pixverse-transition": { serves: "image-to-video", name: "Pixverse Transition", takes: ["first_frame", "last_frame"], resolutions: ["540p", "720p", "1080p"] },
} as const satisfies Record<string, Listed>;

export type SessionApp = keyof typeof SESSION_APPS;

/** What a session app is given beside the words, and can't run without. Null for one that says nothing of its own. */
export function takenBy(app: string): NonNullable<Listed["takes"]> | null {
  const listed: Listed | undefined = isSessionApp(app) ? SESSION_APPS[app] : undefined;
  return listed?.takes ?? null;
}

/** The sizes a video can be asked for in from an app, smallest first. */
export function resolutionsFor(app: string): readonly [VideoResolution, ...VideoResolution[]] {
  const listed: Listed | undefined = isSessionApp(app) ? SESSION_APPS[app] : undefined;
  return listed?.resolutions ?? ["720p", "1080p"];
}

/** The size a video starts at: 720p, or the next size up from a model that doesn't make it. */
export function usualResolution(app: string): VideoResolution {
  const makes = resolutionsFor(app);
  return makes.find((resolution) => VIDEO_RESOLUTIONS.indexOf(resolution) >= VIDEO_RESOLUTIONS.indexOf("720p")) ?? makes[0];
}

/** The lengths to choose from for a video from an app, in seconds: its own, or else the usual ones. */
export function lengthsFor(app: string, usual: ReadonlyArray<number>): ReadonlyArray<number> {
  const listed: Listed | undefined = isSessionApp(app) ? SESSION_APPS[app] : undefined;
  return listed?.lengths ?? usual;
}

/** Those of some shapes that an app makes. */
export function shapesFor<T extends string>(app: string, usual: ReadonlyArray<T>): T[] {
  const listed: Listed | undefined = isSessionApp(app) ? SESSION_APPS[app] : undefined;
  const makes: ReadonlyArray<string> | undefined = listed?.shapes;
  return usual.filter((shape) => makes?.includes(shape) ?? true);
}

/**
 * The model behind a name on the network. A hosted model is listed once for each size it sells, as
 * `storyboard/fal-kling-o3-t2v--720p5s`, and the model is the name before the dashes. What is set for a model
 * holds for every size of it, the ones listed later included.
 */
export const modelOf = (app: string): string => app.split("--", 1)[0] || app;

/**
 * The app a name on the network belongs to. The network lists a hosted model once for each size it sells, as
 * `storyboard/fal-flux-schnell--8mp`, and this instance shows it once, under the name before the dashes. Any
 * other app is its own.
 */
export function listedApp(app: string): string {
  const base = modelOf(app);
  return isSessionApp(base) ? base : app;
}

export const isSessionApp = (app: string): app is SessionApp => Object.hasOwn(SESSION_APPS, app);

/** The capability an app serves: its own name, or for a session app the capability it stands in for. */
export const capabilityOf = (app: string): string => (isSessionApp(app) ? SESSION_APPS[app].serves : app);

/**
 * Where an app sits in the studio's picker: session apps first, in the order above, so a new draft starts on
 * the model the chat agent uses; then the rest.
 */
export const studioRank = (app: string): number => (isSessionApp(app) ? Object.keys(SESSION_APPS).indexOf(app) : Number.POSITIVE_INFINITY);

/** The session apps that stand in for a capability, in the order they are listed. */
export const sessionAppsServing = (capability: string): SessionApp[] => (Object.keys(SESSION_APPS) as SessionApp[]).filter((app) => SESSION_APPS[app].serves === capability);
