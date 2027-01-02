"use client";

import type { MediaItem, MediaKind, Offering } from "@livepeer/api-client/types";
import { Button, Chip, EmptyState, Input, Page, cn } from "@livepeer/ui";
import { AudioLines, FolderOpen, Image as ImageIcon, Play, Search, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Develops } from "../media/develops";
import { MediaStill } from "../media/media-still";
import type { ResultReporting } from "../reporting/result-report";
import { useAccount } from "../shell/account";
import { LIBRARY_HEAD } from "../shell/page-heads";
import { LibraryEmpty } from "./library-empty";
import { LibraryRoom } from "./library-room";

export interface LibraryScreenProps {
  initialItems: MediaItem[];
  /** They were read a while ago: they are shown, and read again behind that. */
  behind?: boolean;
  /** One of them to open on. */
  openOn?: string | null;
  /** Capabilities that act on existing media: convert, trim, export and so on. */
  mediaActions: ReadonlyArray<Offering>;
  search: (filter: { query: string; kind?: MediaKind }) => Promise<MediaItem[]>;
  remove: (id: string) => Promise<boolean>;
  /** Shows something of theirs to everyone in the workspace, or takes it back. Absent where nothing can be shared. */
  share?: (id: string, shared: boolean) => Promise<boolean>;
  onOpenInStudio: (item: MediaItem) => void;
  onUseInChat: (item: MediaItem) => void;
  onRunAction: (item: MediaItem, app: string) => void;
  /** How something made here is reported. Absent for a guest. */
  reporting?: ResultReporting;
}

const KINDS: Array<{ value: MediaKind | "all"; label: string }> = [
  { value: "all", label: "All" },
  { value: "video", label: "Video" },
  { value: "image", label: "Image" },
  { value: "audio", label: "Audio" },
];
const KIND_ICON = { video: Play, image: ImageIcon, audio: AudioLines } as const;
const ASPECT = { "16:9": "aspect-video", "9:16": "aspect-[9/16]", "1:1": "aspect-square" } as const;

export function LibraryScreen({ initialItems, behind = false, openOn = null, mediaActions, search, remove, share, onOpenInStudio, onUseInChat, onRunAction, reporting }: LibraryScreenProps) {
  const account = useAccount();
  // A gateway that says who pays also keeps what someone makes to them until they share it. An older one shares it all.
  // Someone alone in a workspace has nobody to share with, and isn't asked whose anything is.
  const workspace = account?.kind === "workspace" && account.paid_by !== undefined && account.member_count > 1 && share ? account.name : null;
  const [whose, setWhose] = useState<"mine" | "shared">("mine");
  const [items, setItems] = useState(initialItems);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<MediaKind | "all">("all");
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<MediaItem | null>(null);
  const first = useRef(true);
  const searchRef = useRef(search);
  searchRef.current = search;

  // It grows out of its tile, so there has to be a page with the tile on it first.
  const opening = useRef(initialItems.find(({ id }) => id === openOn) ?? null);
  useEffect(() => setSelected(opening.current), []);

  // Whatever someone does here themselves is newer than what was asked for as it opened.
  const touched = useRef(false);
  useEffect(() => {
    if (!behind) return;
    let gone = false;
    searchRef
      .current({ query: "" })
      .then((now) => {
        if (!gone && !touched.current) setItems(now);
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, []);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    touched.current = true;
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const next = await searchRef.current({ query, ...(kind === "all" ? {} : { kind }) });
        if (!cancelled) {
          setItems(next);
          setFailed(false);
        }
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, kind]);

  const shown = workspace ? items.filter((item) => (whose === "mine" ? item.mine : item.shared)) : items;
  const discard = async (item: MediaItem): Promise<boolean> => {
    touched.current = true;
    if (!(await remove(item.id))) return false;
    const at = shown.findIndex(({ id }) => id === item.id);
    setSelected(shown[at + 1] ?? shown[at - 1] ?? null);
    setItems((current) => current.filter(({ id }) => id !== item.id));
    return true;
  };
  const pass = async (item: MediaItem): Promise<boolean> => {
    touched.current = true;
    const shared = !item.shared;
    if (!share || !(await share(item.id, shared))) return false;
    const now = { ...item, shared };
    setItems((current) => current.map((entry) => (entry.id === item.id ? now : entry)));
    setSelected((current) => (current?.id === item.id ? now : current));
    return true;
  };
  const filtered = query.trim() !== "" || kind !== "all";

  return (
    <Page {...LIBRARY_HEAD}>
      {workspace ? (
        <div className="mb-4 flex min-w-0 gap-1.5" role="group" aria-label="Whose">
          <Chip selected={whose === "mine"} aria-pressed={whose === "mine"} onClick={() => setWhose("mine")}>Yours</Chip>
          <Chip selected={whose === "shared"} aria-pressed={whose === "shared"} onClick={() => setWhose("shared")} className="min-w-0"><span className="truncate">Shared in {workspace}</span></Chip>
        </div>
      ) : null}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[240px] flex-1 sm:max-w-[420px]">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="A runner at night, neon, harbour…"
            aria-label="Search your library by content"
            className="pl-10"
          />
        </div>
        <div className="flex gap-1.5" role="group" aria-label="Media type">
          {KINDS.map((entry) => (
            <Chip key={entry.value} selected={kind === entry.value} aria-pressed={kind === entry.value} onClick={() => setKind(entry.value)}>
              {entry.label}
            </Chip>
          ))}
        </div>
      </div>

      {failed ? (
        <EmptyState icon={FolderOpen} title="The library didn't load" body="Check your connection and try the search again." action={<Button onClick={() => setQuery((value) => `${value} `.trimStart())}>Try again</Button>} />
      ) : shown.length === 0 ? (
        filtered ? (
          <EmptyState icon={Search} title="Nothing matches" body="Try describing what's on screen: a place, an action, a colour, a time of day." />
        ) : (
          <LibraryEmpty
            title={workspace && whose === "shared" ? "Nothing shared yet" : "Your library is empty"}
            body={workspace && whose === "shared" ? `Open something of yours and press Share to show it to everyone in ${workspace}.` : "Shots you generate in Chat or Create are saved here, along with anything you upload."}
          />
        )
      ) : (
        <ul className={cn("columns-2 gap-3 transition-opacity duration-200 md:columns-3 xl:columns-4 2xl:columns-5 [&>li]:mb-3", loading && "opacity-60")}>
          {shown.map((item) => {
            const Icon = KIND_ICON[item.kind];
            return (
              <li key={item.id} className="break-inside-avoid">
                <button
                  type="button"
                  data-item={item.id}
                  onClick={() => setSelected(item)}
                  className={cn("group relative block w-full overflow-hidden rounded-media bg-muted text-left ring-1 ring-hairline transition-transform duration-300 ease-out-expo active:scale-[0.985]", item.kind === "audio" ? "aspect-[16/7]" : ASPECT[item.aspect])}
                >
                  <Develops><MediaStill image={item.image} video={item.video} artwork={item.artwork} still /></Develops>
                  <span className="absolute left-2.5 top-2.5 z-[2] inline-flex h-6 items-center gap-1 rounded-full bg-black/45 px-2 font-mono text-[11px] text-white backdrop-blur-md">
                    <Icon className="size-3" aria-hidden />
                    {item.duration_seconds ? `${item.duration_seconds}s` : item.kind}
                  </span>
                  {workspace && whose === "mine" && item.shared ? <span className="absolute right-2.5 top-2.5 z-[2] inline-flex h-6 items-center gap-1 rounded-full bg-black/45 px-2 text-[11px] text-white backdrop-blur-md"><Users className="size-3" aria-hidden />Shared</span> : null}
                  <span className="absolute inset-x-0 bottom-0 z-[2] p-3 text-body font-medium leading-5 text-white">
                    {item.title}
                    {workspace && whose === "shared" ? <span className="block truncate text-[12px] font-normal leading-4 text-white/70">{item.mine ? "You" : item.made_by}</span> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {selected ? (
        <LibraryRoom
          items={shown}
          item={selected}
          onLook={setSelected}
          onGone={() => setSelected(null)}
          mediaActions={mediaActions}
          remove={discard}
          share={workspace ? pass : undefined}
          onOpenInStudio={onOpenInStudio}
          onUseInChat={onUseInChat}
          onRunAction={onRunAction}
          reporting={reporting}
        />
      ) : null}
    </Page>
  );
}
