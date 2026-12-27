import "server-only";

import { hasLanguageModel, type AgentModel, type Offering, type Sourced } from "@livepeer/api-client";
import { capabilitiesFor, filterCapabilities, placeCapability, type CapabilityKind, type Surface } from "@livepeer/config";

import { mockMode } from "./auth/secret";
import { instance } from "./instance";
import { describeProfile } from "./models";

const SURFACE_LABEL: Record<Surface, string> = { chat: "Chat", studio: "Create", characters: "Characters", library: "Library", live: "Live mode" };
const KIND_LABEL = {
  "stream-support": "stream support",
  "realtime-character": "real-time character",
  "realtime-session": "real-time session",
  understanding: "understanding",
  generation: "generation",
  language: "language",
  "media-action": "media action",
  unmapped: "no dedicated surface",
} as const;

/** Kinds that only open a session: a single request to one is refused, or worse, half started. */
const SESSION_KINDS: ReadonlySet<CapabilityKind> = new Set(["realtime-session", "stream-support", "realtime-character"]);

/** A model on offer, and what the instance does with it. */
export interface CatalogueEntry {
  offering: Offering;
  /** Where the instance presents it: "Chat, Create", or "Catalogue, API and MCP only". */
  placement: string;
  kind: string;
  /** It only opens a session, so it isn't run with a single request. */
  session: boolean;
}

/** The capabilities this instance offers, each with where it is presented. */
export async function catalogue(offerings: Offering[]): Promise<CatalogueEntry[]> {
  const { capabilities } = await instance();
  return filterCapabilities(offerings, capabilities).map((offering) => {
    const placement = placeCapability(offering, capabilities?.overrides);
    return {
      offering,
      kind: KIND_LABEL[placement.kind],
      placement: placement.surfaces.length > 0 ? placement.surfaces.map((surface) => SURFACE_LABEL[surface]).join(", ") : "Catalogue, API and MCP only",
      session: SESSION_KINDS.has(placement.kind),
    };
  });
}

/** Capabilities the composer can hand a request to: those placed in chat (generation, language, understanding). */
export async function composerOfferings(offerings: Offering[]): Promise<Offering[]> {
  const { capabilities } = await instance();
  return capabilitiesFor("chat", filterCapabilities(offerings, capabilities), capabilities?.overrides);
}

/**
 * Whether the agent has nobody to answer it. Only the live agent needs a language model on offer; the mock one
 * answers by itself.
 */
export function chatUnavailable(agentModels: Sourced<AgentModel[]>, offerings: Offering[]): boolean {
  return agentModels.source === "live" && !hasLanguageModel(offerings);
}

/** Real-time sessions the instance offers in Live, without the transcoding and delivery that support them. */
export async function liveOfferings(offerings: Offering[]): Promise<Offering[]> {
  const { capabilities } = await instance();
  return capabilitiesFor("live", filterCapabilities(offerings, capabilities), capabilities?.overrides).filter((offering) => !/transcode|delivery|ffmpeg|publish/.test(offering.app));
}

/** Capabilities offered as actions on existing media. */
export async function mediaActions(offerings: Offering[]): Promise<Offering[]> {
  const { capabilities } = await instance();
  return filterCapabilities(offerings, capabilities).filter(
    (offering) => placeCapability(offering, capabilities?.overrides).mediaAction && offering.modes.includes("single-shot"),
  );
}

/**
 * Capabilities Create runs: those offered and placed in Create. On the network, only those this app
 * knows how to ask for: the rest would be refused when someone pressed Generate.
 */
export async function studioOfferings(offerings: Offering[]): Promise<Offering[]> {
  const { capabilities } = await instance();
  const placed = capabilitiesFor("studio", filterCapabilities(offerings, capabilities), capabilities?.overrides);
  if (mockMode()) return placed;
  const known = await Promise.all(placed.map(async (offering) => (await describeProfile(offering.app, false)) !== null));
  return placed.filter((_offering, index) => known[index]);
}

