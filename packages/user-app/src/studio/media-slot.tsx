"use client";

import type { MediaItem } from "@livepeer/api-client/types";
import { Sheet, cn } from "@livepeer/ui";
import { Film, RotateCw, Upload, X } from "lucide-react";
import { useRef, useState } from "react";

import { MediaStill } from "../media/media-still";
import { fillSlot, type SlotInput, type SlotSpec } from "./mediums";

/** How a signed-in person fills a slot. A guest has neither, and is asked to sign in. */
export interface SlotSources {
  /** Loads the person's library. */
  loadLibrary: () => Promise<MediaItem[]>;
  /** Sends a file from this device to the library and answers with the item. Throws an Error whose message says why not. */
  upload: (file: File) => Promise<MediaItem>;
}

export interface MediaSlotProps {
  slot: SlotSpec;
  value: SlotInput | null;
  onChange: (value: SlotInput | null) => void;
  /** Told when a file starts and stops being sent, so Generate can wait for it. */
  onSending: (sending: boolean) => void;
  sources?: SlotSources | undefined;
  /** Called when a guest presses the slot. */
  onGuest?: (() => void) | undefined;
  /** What the tray says under its title, where a file from the device does not join the library. */
  note?: string | undefined;
  /** In an empty frame: the whole of it, or one of several places in it. */
  place?: "frame" | "tile" | undefined;
}

const ACCEPT: Record<"image" | "video", string> = { image: "image/jpeg,image/png,image/webp", video: "video/mp4,video/quicktime,video/webm" };
const wants = (slot: SlotSpec): string => (slot.accepts.length > 1 ? "picture or video" : slot.accepts[0] === "video" ? "video" : "picture");

/**
 * One input of a draft. A file dropped or chosen here goes to the library first, then onto the request by its
 * id, as an attachment in chat does. Something already in the library is chosen from the same tray.
 */
export function MediaSlot({ slot, value, onChange, onSending, sources, onGuest, note, place }: MediaSlotProps) {
  const { label, icon: Icon, compact = false } = slot;
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [picking, setPicking] = useState(false);
  const [library, setLibrary] = useState<MediaItem[] | null>(null);
  const [libraryFailed, setLibraryFailed] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ file: File; why: string } | null>(null);

  const open = async () => {
    if (!sources) return onGuest?.();
    setPicking(true);
    setLibraryFailed(false);
    try {
      setLibrary((await sources.loadLibrary()).filter((item) => fillSlot(slot, item) !== null));
    } catch {
      setLibraryFailed(true);
    }
  };

  const send = async (file: File | undefined) => {
    if (!file) return;
    if (!sources) return onGuest?.();
    const kind = file.type.startsWith("video/") ? "video" : file.type.startsWith("image/") ? "image" : null;
    if (!kind || !slot.accepts.includes(kind)) {
      setFailed(null);
      setPicking(false);
      return setFailed({ file, why: `This takes a ${wants(slot)}.` });
    }
    setPicking(false);
    setFailed(null);
    setSending(file.name);
    onSending(true);
    try {
      onChange(fillSlot(slot, await sources.upload(file)));
    } catch (cause) {
      setFailed({ file, why: cause instanceof Error ? cause.message : "That file didn't upload. Try again." });
    } finally {
      setSending(null);
      onSending(false);
    }
  };

  const name = label.toLowerCase();
  return (
    <div
      className={cn(
        "group",
        place === "frame"
          ? "absolute inset-0"
          : [
              "relative overflow-hidden border transition-[border-color,background-color] duration-200",
              place === "tile" ? "h-[88px] w-full max-w-[168px] rounded-tool bg-panel sm:h-[112px]" : cn("min-w-0 flex-1 rounded-media bg-card", compact ? "h-[72px]" : "h-[104px]"),
              value ? "border-hairline" : failed ? "border-dashed border-destructive/60" : place === "tile" ? "border-hairline hover:border-ring hover:bg-card" : "border-dashed border-input hover:border-ring hover:bg-hover",
            ],
      )}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        void send(event.dataTransfer.files[0]);
      }}
    >
      <input ref={fileRef} type="file" accept={slot.accepts.map((kind) => ACCEPT[kind]).join(",")} className="sr-only" tabIndex={-1} aria-hidden onChange={(event) => { void send(event.target.files?.[0]); event.target.value = ""; }} />
      {sending ? (
        <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-muted-foreground">
          <Upload className="size-[18px] animate-breathe" strokeWidth={1.75} aria-hidden />
          <span data-clear className="max-w-full truncate px-2 text-caption font-medium">Uploading {sending}…</span>
        </div>
      ) : failed ? (
        <button type="button" onClick={() => void send(failed.file)} aria-label={`${label} didn't upload. ${failed.why} Press to try again.`} className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-2 text-center text-destructive">
          <RotateCw className="size-4" strokeWidth={1.75} aria-hidden />
          <span data-clear role="alert" className="line-clamp-2 text-[11px] font-medium leading-tight">{failed.why}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void open()}
          aria-label={value ? `${label}: ${value.title}. Press to replace.` : `Add ${name}${slot.required ? ", needed to generate" : ""}`}
          className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-muted-foreground transition-colors group-hover:text-foreground"
        >
          {value?.video && !value.image ? (
            // eslint-disable-next-line jsx-a11y/media-has-caption -- only its opening frame, as a picture of it
            <video src={`${value.video}#t=0.1`} muted playsInline preload="metadata" tabIndex={-1} aria-hidden className="absolute inset-0 size-full object-cover" />
          ) : value?.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- a library still; the slot reserves its size, and shows nearer its top, where a face is
            <img src={value.image} alt="" className="absolute inset-0 size-full object-cover object-[50%_15%]" />
          ) : value ? (
            <>
              <Film className="size-[18px] text-foreground" strokeWidth={1.75} aria-hidden />
              <span data-clear className="max-w-full truncate px-2 text-caption font-medium text-foreground">{value.title}</span>
            </>
          ) : place === "frame" ? (
            <span data-clear className="inline-flex h-10 items-center gap-2 rounded-control border border-hairline bg-panel px-3.5 text-body text-muted-foreground transition-colors duration-200 group-hover:bg-card group-hover:text-foreground">
              <Icon className="size-[17px]" strokeWidth={1.6} aria-hidden />
              Add a {name}
            </span>
          ) : (
            <>
              <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
              <span className="max-w-full truncate px-2 text-caption font-medium">{label}</span>
            </>
          )}
        </button>
      )}
      {value?.seconds ? <span aria-hidden className="pointer-events-none absolute bottom-1.5 left-1.5 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium tabular-nums text-white backdrop-blur-md">{value.seconds}{"\u00a0"}s</span> : null}
      {value || failed ? (
        <button
          type="button"
          onClick={() => {
            setFailed(null);
            onChange(null);
          }}
          aria-label={`Remove ${name}`}
          className="absolute right-2.5 top-2.5 inline-flex size-[26px] items-center justify-center rounded-[6px] bg-black/65 text-white backdrop-blur-md transition-transform active:scale-[0.92]"
        >
          <X className="size-3.5" />
        </button>
      ) : null}

      <Sheet open={picking} onOpenChange={setPicking} title={`Add ${/^[aeiou]/.test(name) ? "an" : "a"} ${name}`} description={note ?? `A ${wants(slot)} from this device joins your library first, so you can use it again.`}>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-field border border-border bg-card text-body font-medium text-foreground transition-[background-color,transform] duration-200 ease-out-expo hover:bg-hover active:scale-[0.97]"
        >
          <Upload className="size-4" aria-hidden />
          Upload from this device
        </button>
        <p className="mb-2 mt-4 text-caption font-medium text-muted-foreground">From your library</p>
        {libraryFailed ? (
          <p role="alert" className="text-body text-destructive">Your library didn't load. Close this and try again.</p>
        ) : library === null ? (
          <div className="grid grid-cols-3 gap-2" aria-busy>
            {Array.from({ length: 6 }, (_, index) => (
              <span key={index} className="aspect-video animate-breathe rounded-field bg-secondary" />
            ))}
          </div>
        ) : library.length === 0 ? (
          <p className="text-body text-muted-foreground">No {wants(slot)}s in your library yet. Upload one, or make one in Create.</p>
        ) : (
          <ul className="grid max-h-[50dvh] grid-cols-3 gap-2 overflow-y-auto">
            {library.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-label={item.title}
                  aria-pressed={value?.id === item.id}
                  onClick={() => {
                    onChange(fillSlot(slot, item));
                    setPicking(false);
                  }}
                  className={cn("relative block aspect-video w-full overflow-hidden rounded-field ring-1 ring-hairline transition-transform duration-200 active:scale-[0.97]", value?.id === item.id && "ring-2 ring-foreground")}
                >
                  <MediaStill image={item.image} video={item.video} artwork={item.artwork} still />
                  <span className="absolute inset-x-1.5 bottom-1 truncate text-left text-[11px] font-medium text-white">{item.title}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </div>
  );
}
