/**
 * Hosted model endpoints that an orchestrator serves only as sessions, and that this app knows how to ask
 * (docs/generation.md, section 17). Each serves a capability, so it is offered wherever that capability is,
 * under its model's name. An app is listed only once a paid session has confirmed how it is asked, and that
 * its model answers before the session ends, about 70 seconds after it opens. Where several serve a
 * capability, the chat agent uses the first.
 */
export const SESSION_APPS = {
  "storyboard/fal-flux-schnell": { serves: "text-to-image", name: "FLUX schnell" },
  "storyboard/fal-ray-32-t2v": { serves: "text-to-video", name: "Luma Ray 3.2" },
  "storyboard/fal-grok-imagine-video-t2v": { serves: "text-to-video", name: "Grok Imagine" },
  "storyboard/fal-grok-imagine-lite-t2v": { serves: "text-to-video", name: "Grok Imagine Lite" },
} as const satisfies Record<string, { serves: "text-to-image" | "text-to-video"; name: string }>;

export type SessionApp = keyof typeof SESSION_APPS;

export const isSessionApp = (app: string): app is SessionApp => Object.hasOwn(SESSION_APPS, app);

/** The capability an app serves: its own name, or for a session app the capability it stands in for. */
export const capabilityOf = (app: string): string => (isSessionApp(app) ? SESSION_APPS[app].serves : app);

/** The session apps that stand in for a capability, in the order they are listed. */
export const sessionAppsServing = (capability: string): SessionApp[] => (Object.keys(SESSION_APPS) as SessionApp[]).filter((app) => SESSION_APPS[app].serves === capability);
