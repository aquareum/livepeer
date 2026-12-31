/** The sizes a video can be asked for in, by its lines. */
export const VIDEO_RESOLUTIONS = ["480p", "540p", "720p", "1080p"] as const;
export type VideoShape = "16:9" | "9:16" | "1:1";
export type VideoResolution = (typeof VIDEO_RESOLUTIONS)[number];

/** What a video has to be for a model to change it. A rule left out is one its host doesn't state. */
export interface ClipRules {
  /** The shortest and the longest, in seconds. */
  seconds: readonly [number, number];
  /** The least and the most frames a second. */
  fps?: readonly [number, number];
  /** The shortest and the longest a side may be, in pixels. */
  side?: readonly [number, number];
  maxBytes?: number;
  /** How many seconds are charged for each second of the video, where that isn't one: some hosts charge for the video given as well as the one made. */
  charged?: number;
}

interface Listed {
  serves: "text-to-image" | "text-to-video" | "image-edit" | "image-to-video" | "video-to-video";
  name: string;
  /** What it does, where that is narrower than its capability. */
  does?: string;
  takes?: ReadonlyArray<"source" | "first_frame" | "last_frame" | "reference">;
  /** The most reference pictures it follows. */
  references?: number;
  /** Set for a model that changes a video. What it makes is as long as that video, and is charged for by it. */
  clip?: ClipRules;
  /** The sizes a video model makes, smallest first, where they aren't 720p and 1080p. */
  resolutions?: readonly [VideoResolution, ...VideoResolution[]];
  /** The lengths to choose from, in seconds, the usual one first, where they aren't the usual ones up to 15. */
  lengths?: readonly [number, ...number[]];
  /** The shapes a video model makes, where it doesn't make all three. */
  shapes?: readonly [VideoShape, ...VideoShape[]];
  /** Left out of Create while something else on offer does the same work. It is still sold by name through the API. */
  outclassed?: true;
}

/**
 * Hosted model endpoints that an orchestrator serves only as sessions, and that this app knows how to ask
 * (docs/generation.md, section 17). Each serves a capability, so it is offered wherever that capability is,
 * under its model's name. An app stays listed only if a paid session confirms how it is asked and that it
 * answers. Where several serve a capability, the best is listed first: the lists people pick from keep this
 * order, and a new draft and the chat agent start on the first. A model added later goes where its quality puts
 * it, not at the end. `takes` is what one is given beside the words, where it is less than its capability takes,
 * and it can't run without them.
 */
export const SESSION_APPS = {
  "storyboard/fal-flux-schnell": { serves: "text-to-image", name: "FLUX schnell" },
  // Video from words, best first (docs/generation.md, section 17, "Best first"). Muse Video 2, and HappyWan from
  // words, are kept out of Create until a paid run of each has made its video.
  "storyboard/fal-kling-45-t2v": { serves: "text-to-video", name: "Kling 4.5", resolutions: ["480p", "1080p"] },
  "storyboard/fal-muse-video-2-t2v": { serves: "text-to-video", name: "Muse Video 2", resolutions: ["720p"], lengths: [7, 10, 15], outclassed: true },
  // Sold for 4, 7, 9, 12 seconds and up, so a length between two is charged as the longer.
  "storyboard/fal-seedance-26-t2v": { serves: "text-to-video", name: "Seedance 2.6", resolutions: ["720p"], lengths: [4, 7, 12] },
  "storyboard/fal-pixverse-v7-t2v": { serves: "text-to-video", name: "Pixverse 7", resolutions: ["480p", "720p", "1080p"] },
  "storyboard/fal-happywan-t2v": { serves: "text-to-video", name: "HappyWan", resolutions: ["480p", "720p", "1080p"], outclassed: true },
  "storyboard/fal-minimax-h3-t2v": { serves: "text-to-video", name: "MiniMax H3", resolutions: ["720p"], lengths: [5, 10] },
  "storyboard/fal-ray-32-t2v": { serves: "text-to-video", name: "Luma Ray 3.2", lengths: [5] },
  "storyboard/fal-grok-imagine-video-t2v": { serves: "text-to-video", name: "Grok Imagine" },
  "storyboard/fal-grok-imagine-lite-t2v": { serves: "text-to-video", name: "Grok Imagine Lite", outclassed: true },
  "storyboard/fal-veo-t2v": { serves: "text-to-video", name: "Veo 3.1 Fast", lengths: [4, 6, 8], shapes: ["16:9", "9:16"] },
  "storyboard/fal-wan-22-5b-t2v": { serves: "text-to-video", name: "Wan 2.2", resolutions: ["720p"], lengths: [5] },
  "storyboard/fal-kontext-edit": { serves: "image-edit", name: "FLUX Kontext", takes: ["source"] },
  // Video from a picture, best first.
  "storyboard/fal-kling-45-i2v": { serves: "image-to-video", name: "Kling 4.5", takes: ["first_frame"], resolutions: ["480p", "1080p"] },
  "storyboard/fal-muse-video-2-i2v": { serves: "image-to-video", name: "Muse Video 2", takes: ["first_frame"], resolutions: ["720p"], lengths: [7, 10, 15], outclassed: true },
  "storyboard/fal-happywan-i2v": { serves: "image-to-video", name: "HappyWan", takes: ["first_frame"], resolutions: ["480p", "720p", "1080p"] },
  "storyboard/fal-grok-imagine-lite-i2v": { serves: "image-to-video", name: "Grok Imagine Lite", takes: ["first_frame"], outclassed: true },
  // Both keep the length, movement and sound of the video they are given (docs/generation.md, section 18).
  "storyboard/fal-happywan-edit": { serves: "video-to-video", name: "HappyWan Edit", does: "Restyles your video, or changes one thing in it", takes: ["source"], references: 1, resolutions: ["480p", "720p", "1080p"], clip: { seconds: [2, 15], charged: 2, fps: [24, 60], side: [240, 4096], maxBytes: 100 * 1024 * 1024 } },
  "storyboard/fal-h3-max-recast": { serves: "video-to-video", name: "MiniMax H3 Recast", does: "Puts someone else in your video, from a photo", takes: ["source", "reference"], references: 4, clip: { seconds: [5, 15] } },
  "storyboard/fal-pixverse-transition": { serves: "image-to-video", name: "Pixverse Transition", takes: ["first_frame", "last_frame"], resolutions: ["540p", "720p", "1080p"] },
} as const satisfies Record<string, Listed>;

export type SessionApp = keyof typeof SESSION_APPS;

/** What a session app is given beside the words, and can't run without. Null for one that says nothing of its own. */
export function takenBy(app: string): NonNullable<Listed["takes"]> | null {
  const listed: Listed | undefined = isSessionApp(app) ? SESSION_APPS[app] : undefined;
  return listed?.takes ?? null;
}

/** The most reference pictures a session app follows. */
export function referencesTo(app: string): number {
  const listed: Listed | undefined = isSessionApp(app) ? SESSION_APPS[app] : undefined;
  return listed?.references ?? 0;
}

/** What a video has to be for an app to change it. Null for one that makes its own, or that says nothing of it. */
export function clipRulesFor(app: string): ClipRules | null {
  const listed: Listed | undefined = isSessionApp(app) ? SESSION_APPS[app] : undefined;
  return listed?.clip ?? null;
}

/** The seconds an app has to be paid for to change a video of this length. */
export const secondsCharged = (app: string, seconds: number): number => seconds * (clipRulesFor(app)?.charged ?? 1);

/** Whether Create leaves a model out while something else on offer does the same work. */
export function isOutclassed(app: string): boolean {
  const listed: Listed | undefined = isSessionApp(app) ? SESSION_APPS[app] : undefined;
  return listed?.outclassed ?? false;
}

/** What a session app does, where that is narrower than the capability it serves. */
export function doesOf(app: string): string | null {
  const listed: Listed | undefined = isSessionApp(app) ? SESSION_APPS[app] : undefined;
  return listed?.does ?? null;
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
