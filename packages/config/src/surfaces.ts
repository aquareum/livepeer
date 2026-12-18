import type { InstanceConfig } from "./generated";
import { isSessionApp } from "./session-apps";

/** Where a capability is presented. "live" is the Live tab of Create, and "studio" the rest of it, from when the section was called that. */
export type Surface = "chat" | "studio" | "characters" | "library" | "live";

export type CapabilityKind =
  | "stream-support"
  | "realtime-character"
  | "realtime-session"
  | "understanding"
  | "generation"
  | "language"
  | "media-action"
  | "unmapped";

export interface CapabilityInput {
  app: string;
  modes: ReadonlyArray<string>;
}

export interface CapabilityPlacement {
  kind: CapabilityKind;
  surfaces: Surface[];
  /** Offered as an action on existing media in the library. */
  mediaAction: boolean;
}

interface Rule {
  kind: CapabilityKind;
  surfaces: Surface[];
  mediaAction?: boolean;
  test: (name: string, capability: CapabilityInput) => boolean;
}

const persistent = (capability: CapabilityInput) => capability.modes.includes("persistent");

/** A model endpoint named for its host and model, as `fal-kling-o3-t2v`. */
const ENDPOINT = /^fal-/;
/** Endpoints that read media and report back: speech to text, models that watch or listen, segmentation. */
const READS = /-asr$|-omni(-|$)|^fal-sam\d/;

/**
 * Rules in priority order. Discovery gives only an app name and its modes, so placement is
 * decided from those (docs/architecture.md). `name` is the last path segment of the app.
 */
const RULES: Rule[] = [
  {
    kind: "stream-support",
    surfaces: ["live"],
    test: (name) => /^live-(transcode|delivery)$/.test(name) || /-live$/.test(name) || /-publish(-|$)/.test(name),
  },
  { kind: "realtime-character", surfaces: ["characters"], test: (name, c) => persistent(c) && /avatar|character/.test(name) },
  // The session endpoints this app knows how to ask stand in for a capability. They are picked in Create.
  // In chat the agent picks one itself, so they are not listed there (docs/generation.md, section 17).
  { kind: "generation", surfaces: ["studio"], test: (_name, c) => isSessionApp(c.app) },
  // Hosted model endpoints and media tools that an orchestrator serves only as sessions (the control center's
  // `storyboard/fal-*` and `ffmpeg-*`). They make or read media on request, so they are named for what they do,
  // not as Live looks. They declare no wire profile, so no surface knows what to send the rest: they are placed on none.
  { kind: "understanding", surfaces: [], test: (name, c) => persistent(c) && ENDPOINT.test(name) && READS.test(name) },
  { kind: "language", surfaces: [], test: (name, c) => persistent(c) && ENDPOINT.test(name) && /-text$/.test(name) },
  { kind: "generation", surfaces: [], test: (name, c) => persistent(c) && ENDPOINT.test(name) },
  { kind: "media-action", surfaces: [], test: (name, c) => persistent(c) && /^ff(mpeg|probe)-/.test(name) },
  { kind: "realtime-session", surfaces: ["live"], test: (_name, c) => persistent(c) },
  {
    kind: "understanding",
    surfaces: ["chat", "library"],
    test: (name) => /-understanding$|^transcription$|^translation$|-metadata$|-extract-frame$|-to-text$/.test(name),
  },
  {
    kind: "generation",
    surfaces: ["chat", "studio"],
    test: (name) => /^(text|image|video|audio)-to-(video|image|3d|speech|music|audio)$|^image-edit$|^music$/.test(name),
  },
  { kind: "language", surfaces: ["chat"], test: (name, c) => name === "chat" || /(^|\/)chat(\/|$)/.test(c.app) },
  {
    kind: "media-action",
    surfaces: ["library"],
    mediaAction: true,
    test: (name) => /transcode|-scale-|-trim-|-merge-|-compose$|-loudnorm$|-images-to-video$/.test(name),
  },
];

function lastSegment(app: string): string {
  const parts = app.split("/");
  return parts[parts.length - 1] ?? app;
}

/** Assigns a discovered capability to surfaces. Unmapped ones still appear in the catalogue, API and MCP. */
export function placeCapability(
  capability: CapabilityInput,
  overrides?: NonNullable<InstanceConfig["capabilities"]>["overrides"],
): CapabilityPlacement {
  const name = lastSegment(capability.app);
  const rule = RULES.find((entry) => entry.test(name, capability));
  const placement: CapabilityPlacement = rule
    ? { kind: rule.kind, surfaces: [...rule.surfaces], mediaAction: rule.mediaAction ?? false }
    : { kind: "unmapped", surfaces: [], mediaAction: false };
  const override = overrides?.[capability.app]?.surfaces;
  return override ? { ...placement, surfaces: [...override] } : placement;
}

export function capabilitiesFor<T extends CapabilityInput>(
  surface: Surface,
  capabilities: ReadonlyArray<T>,
  overrides?: NonNullable<InstanceConfig["capabilities"]>["overrides"],
): T[] {
  return capabilities.filter((capability) => placeCapability(capability, overrides).surfaces.includes(surface));
}
