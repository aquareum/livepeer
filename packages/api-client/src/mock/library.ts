import { madeFrom, stillFrom } from "../generation-inputs";
import type { Generation, MediaItem } from "../types";
import { shared, type Owner } from "./shared";
import { MOCK_SHOWCASE } from "./showcase";

const DESCRIPTIONS: Record<string, { description: string; tags: string[] }> = {
  sc_harbour: { description: "A fishing harbour at dawn. The camera pushes slowly along the quay; mist lifts off still water and gulls cross the frame.", tags: ["harbour", "dawn", "mist", "boats", "slow push"] },
  sc_ceramics: { description: "A ceramic bowl turning on a wheel beside a window. Wet glaze catches the light through one rotation.", tags: ["ceramics", "close-up", "window light", "rotation"] },
  sc_runner: { description: "A runner on a wet city street at night, followed from the side. Neon signs reflect in the road.", tags: ["night", "city", "runner", "tracking shot", "neon"] },
  sc_orchard: { description: "An aerial descent over rows of apple trees in low autumn sun. Leaves move in a light wind.", tags: ["aerial", "orchard", "autumn", "descent"] },
  sc_poster: { description: "A two-colour risograph poster with a bold geometric sun and wide margins.", tags: ["poster", "risograph", "graphic", "sun"] },
  sc_kitchen: { description: "A kitchen seen through a live camera, restyled as warm gouache with visible brushwork.", tags: ["live", "restyle", "gouache", "kitchen"] },
  sc_tide: { description: "A tide pool in macro as a wave drains away. Anemones open and sunlight ripples over sand.", tags: ["macro", "tide pool", "water", "anemone"] },
  sc_score: { description: "Sparse piano with bowed strings, building once near the end.", tags: ["music", "piano", "strings", "slow build"] },
};

const removed = shared("library.removed", () => new Set<string>());
const added = shared("library.added", (): MediaItem[] => []);
/** The workspace an added item belongs to, and who added it. Items with no entry are in no workspace. */
const homes = shared("library.homes", () => new Map<string, Owner>());
/** What was shared with its workspace, and what was taken back, by item. Without an entry, a sample is as it was seeded. */
const sharing = shared("library.sharing", () => new Map<string, boolean>());

/** What the seeded workspace's people have already made, so its library isn't empty. */
const WORKSPACE_SEED: Record<string, Array<[showcase: string, by: string, person: string, shared?: boolean]>> = {
  wsp_company: [["sc_harbour", "Sam Whitfield", "usr_demo_sam", true], ["sc_poster", "Priya Raman", "usr_demo_priya", true], ["sc_tide", "Sam Whitfield", "usr_demo_sam"], ["sc_ceramics", "Sam Whitfield", "usr_demo_sam"], ["sc_orchard", "Priya Raman", "usr_demo_priya"]],
  wsp_northlight: [
    ["sc_runner", "Inés Castellanos", "usr_demo_ines", true],
    ["sc_poster", "Priya Raman", "usr_demo_priya", true],
    ["sc_kitchen", "Jo Rivera", "usr_demo_adam", true],
    ["sc_harbour", "Jo Rivera", "usr_demo_adam"],
    ["sc_score", "Inés Castellanos", "usr_demo_ines"],
    ["sc_orchard", "Tomás Lindqvist", "usr_demo_tomas", true],
  ],
};

/** The one person whose own workspace starts with the whole showcase in it. */
const SHOWN = { scope: "usr_demo_adam", by: "Jo Rivera", person: "usr_demo_adam" } satisfies Owner;

/** An item with who made it, which decides who sees it. */
interface Kept {
  item: MediaItem;
  person: string | null;
}

function seeded(scope: string | null): Kept[] {
  if (scope === SHOWN.scope) return samples().map((item) => ({ item: { ...item, made_by: SHOWN.by }, person: SHOWN.person }));
  if (scope === null) return samples().map((item) => ({ item, person: null }));
  const all = samples();
  return (WORKSPACE_SEED[scope] ?? []).flatMap(([showcase, by, person, shared = false]) => {
    const item = all.find((entry) => entry.id === `med_${showcase.slice(3)}`);
    return item ? [{ item: { ...item, id: `${item.id}_${scope.slice(4)}`, made_by: by, shared }, person }] : [];
  });
}

function samples(): MediaItem[] {
  return MOCK_SHOWCASE.map((item, index) => ({
    id: `med_${item.id.slice(3)}`,
    kind: item.kind,
    source: item.app.startsWith("live") ? "recording" : "generation",
    title: item.title,
    description: DESCRIPTIONS[item.id]?.description ?? item.prompt,
    tags: DESCRIPTIONS[item.id]?.tags ?? [],
    app: item.app,
    prompt: item.prompt,
    aspect: item.aspect,
    duration_seconds: item.duration_seconds,
    created_at: new Date(Date.UTC(2026, 10, 17, 18) - index * 26 * 3600_000).toISOString(),
    image: item.image,
    video: null,
    artwork: item.artwork,
    made_by: null,
    mine: true,
    shared: false,
  }));
}

function keep(item: MediaItem, owner: Owner | null): void {
  if (owner) homes.set(item.id, owner);
  added.unshift({ ...item, made_by: owner?.by ?? null });
}

/** Finished generations are saved to the library. */
export function addGenerationToLibrary(generation: Generation, owner: Owner | null = null): void {
  if (added.some((item) => item.id === `med_${generation.id}`)) return;
  const from = madeFrom(generation.inputs);
  const words = generation.request.prompt.split(/\s+/).slice(0, 6).join(" ");
  keep({
    id: `med_${generation.id}`,
    kind: generation.request.kind,
    source: "generation",
    title: words.length < generation.request.prompt.length ? `${words}…` : words || (generation.request.kind === "image" ? "Picture" : "Video"),
    description: from ? `${from} ${generation.request.prompt}`.trim() : generation.request.prompt,
    tags: [],
    app: generation.request.app,
    prompt: generation.request.prompt,
    aspect: generation.request.aspect,
    duration_seconds: generation.request.duration_seconds,
    created_at: generation.created_at,
    image: generation.image ?? stillFrom(generation.inputs),
    video: generation.video,
    artwork: generation.artwork,
    made_by: null,
    mine: true,
    shared: false,
  }, owner);
}

/** Adds an item made elsewhere, such as a recorded live session. */
export function addMediaToLibrary(item: MediaItem, owner: Owner | null = null): void {
  keep(item, owner);
}

export interface MediaFilter {
  kind?: MediaItem["kind"];
  source?: MediaItem["source"];
  /** Searches titles, descriptions and tags: what is in the media, not only its name. */
  query?: string;
  /** What the person made, or what is shared with everyone in the workspace, theirs included. Both, left out. */
  whose?: "mine" | "shared";
}

/** An item as one member of its workspace has it, or null when it isn't theirs to see. */
export function seenBy(item: MediaItem, maker: string | null, viewer: string | null): MediaItem | null {
  const shared = sharing.get(item.id) ?? item.shared ?? false;
  const mine = maker === null || maker === viewer;
  return mine || shared ? { ...item, mine, shared } : null;
}

/**
 * The library of one account as `viewer` sees it: what they made there, and what others shared. Without a viewer it is
 * everything there, which is only for a report and for an API key of the workspace's own.
 */
export function listStoredMedia(filter: MediaFilter = {}, scope: string | null = null, viewer: string | null = null): MediaItem[] {
  const here = added.filter((item) => (homes.get(item.id)?.scope ?? null) === scope).map((item): Kept => ({ item, person: homes.get(item.id)?.person ?? null }));
  return [...here, ...seeded(scope)]
    .filter(({ item }) => !removed.has(item.id))
    .flatMap(({ item, person }) => (viewer === null ? { ...item, shared: sharing.get(item.id) ?? item.shared ?? false } : (seenBy(item, person, viewer) ?? [])))
    .filter((item) => matchesMedia(item, filter));
}

/** Shares something with everyone in its workspace, or takes it back. Only who made it can (`mine`), which the caller checks. */
export function setShared(id: string, shared: boolean): void {
  sharing.set(id, shared);
}

/** Whether an item is what a filter asks for. */
export function matchesMedia(item: MediaItem, filter: MediaFilter = {}): boolean {
  const query = filter.query?.trim().toLowerCase();
  if (filter.kind && item.kind !== filter.kind) return false;
  if (filter.source && item.source !== filter.source) return false;
  if (filter.whose && !(filter.whose === "mine" ? item.mine : item.shared)) return false;
  if (!query) return true;
  return [item.title, item.description, ...item.tags].some((text) => text.toLowerCase().includes(query));
}

/** Deletes an item of the viewer's own. One that someone else made is theirs to delete. */
export function deleteStoredMedia(id: string, scope: string | null = null, viewer: string | null = null): boolean {
  if (removed.has(id) || !listStoredMedia({}, scope, viewer).some((item) => item.id === id && item.mine)) return false;
  removed.add(id);
  return true;
}
