"use client";

import type { AgentModel, Character, CharacterCast, MediaItem, Offering, SendMessageInput } from "@livepeer/api-client/types";
import { Chip, EASE_OUT_EXPO, Sheet, cn } from "@livepeer/ui";
import { ArrowUp, Check, ImagePlus, Plus, Upload, UserRound, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode, type Ref } from "react";

import { CharacterPortrait } from "../characters/character-portrait";
import { MediaStill } from "../media/media-still";

import { isVideoApp } from "../lib/offering";
import { AgentModelPicker } from "./agent-model-picker";
import { UPLOAD_TYPES, type DeviceFile, useFileDrop, useSendFiles } from "./attach-files";
import { sendsOn } from "./composer-defaults";

export type Aspect = "16:9" | "9:16" | "1:1";

export interface ComposerValue {
  /** Library items attached to the request, for the agent to watch or work from. */
  attachments: MediaItem[];
  /** A character to put on screen, starting from their portrait. */
  cast: CharacterCast | null;
  prompt: string;
  /**
   * A capability hint for the agent, set by a starting point or a cast character; `null` leaves it
   * to the agent. Not chosen here directly: capabilities are picked in Create.
   */
  app: string | null;
  /** The language model that runs the agent; `null` is Auto. */
  model: string | null;
  aspect: Aspect;
  durationSeconds: number;
}

export interface ComposerProps {
  value: ComposerValue;
  onChange: (value: ComposerValue) => void;
  onSubmit: (value: ComposerValue) => void | Promise<void>;
  offerings: ReadonlyArray<Offering>;
  /** The language models the agent can run on, for its model menu. */
  agentModels: ReadonlyArray<AgentModel>;
  textareaRef?: Ref<HTMLTextAreaElement>;
  placeholder?: string;
  /** Loads the user's library for attaching. */
  loadLibrary?: () => Promise<MediaItem[]>;
  /** Loads the characters the user can put on screen. Without it and without `guest`, the cast button is hidden. */
  loadCharacters?: () => Promise<Character[]>;
  /** Sends a photo or video from this device to the library and answers with the item. Throws an Error whose message says why not. */
  upload?: (file: File) => Promise<MediaItem>;
  /**
   * For someone not signed in: attaching and casting are still offered, and using either sends them to
   * sign in. `characters` says whether the instance has characters switched on.
   */
  guest?: { signIn: () => void; characters: boolean };
  /**
   * No language model is on offer, so words alone can't be answered. What is attached, cast or linked still
   * can be: it says what to do without one.
   */
  chatUnavailable?: boolean;
  /** One line tall until typed in, for the foot of a conversation. */
  compact?: boolean;
  /** Why nothing can be sent for now, in a few words. What is written stays. */
  held?: string | null;
  /** The person's preference. Off, Enter adds a line and ⌘ Enter or Ctrl Enter sends. */
  enterSends?: boolean;
}

/** What can be attached: something to watch or something to start a shot from. */
const attachable = (item: MediaItem) => item.kind === "video" || item.kind === "image";

/**
 * The message a composer sends. With only attachments, it asks for a video to be understood, or for a
 * picture to be brought to life.
 */
export function messageFrom(value: ComposerValue): SendMessageInput {
  const fallback = value.attachments.some((item) => item.kind === "video") ? "Summarise this and list the key moments." : "Bring this picture to life.";
  return {
    text: value.prompt.trim() || fallback,
    app: value.app,
    aspect: value.aspect,
    duration_seconds: value.durationSeconds,
    ...(value.attachments.length > 0 ? { attachment_ids: value.attachments.map((item) => item.id) } : {}),
    ...(value.cast ? { character_slug: value.cast.slug } : {}),
    ...(value.model ? { agent_model: value.model } : {}),
  };
}

const ASPECTS: Aspect[] = ["16:9", "9:16", "1:1"];
const DURATIONS = [5, 10, 15];

const TOOL = "inline-flex size-10 items-center justify-center rounded-tool text-muted-foreground transition-[background-color,color,transform] duration-200 ease-out-expo hover:bg-hover hover:text-foreground active:scale-[0.92] md:size-9";

/** A picture or video in the box. It breathes while it is sent. */
function Attached({ title, sending = false, onRemove, children }: { title: string; sending?: boolean; onRemove: () => void; children: ReactNode }) {
  return (
    <li title={title} className="relative h-[54px] w-24 overflow-hidden rounded-tool bg-muted">
      <div className={cn("absolute inset-0", sending && "animate-breathe")}>{children}</div>
      {sending ? <span role="status" className="sr-only">Uploading {title}</span> : null}
      <button type="button" aria-label={`Remove ${title}`} onClick={onRemove} className="absolute right-1 top-1 inline-flex size-[22px] items-center justify-center rounded-[6px] bg-black/65 text-white transition-colors before:absolute before:-inset-2.5 hover:bg-black/80">
        <X className="size-[13px]" aria-hidden />
      </button>
    </li>
  );
}

/** A file from this device, shown from the device. */
function FileStill({ file }: { file: DeviceFile }) {
  if (file.kind === "video") return <video src={`${file.preview}#t=0.1`} muted playsInline preload="metadata" tabIndex={-1} aria-hidden className="size-full object-cover" />;
  // eslint-disable-next-line @next/next/no-img-element -- the file itself, which has no address to optimize
  return <img src={file.preview} alt="" className="size-full object-cover" />;
}

function cycle<T>(options: ReadonlyArray<T>, current: T): T {
  const next = options[(options.indexOf(current) + 1) % options.length];
  return next ?? current;
}

/**
 * The one object on the home screen. Its corners step inwards: 16 outside, 8 of space, 8 inside. Video
 * parameters appear only when the request is a video, and send stays dim until there is something to send.
 */
export function Composer({
  value,
  onChange,
  onSubmit,
  offerings,
  agentModels,
  textareaRef,
  placeholder = "A slow push along a harbour at first light…",
  compact = false,
  chatUnavailable = false,
  enterSends = true,
  loadLibrary,
  loadCharacters,
  upload,
  guest,
  held = null,
}: ComposerProps) {
  const [picking, setPicking] = useState(false);
  const [library, setLibrary] = useState<MediaItem[] | null>(null);
  const [libraryFailed, setLibraryFailed] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const openPicker = async () => {
    if (!loadLibrary) return guest?.signIn();
    setPicking(true);
    setLibraryFailed(false);
    try {
      setLibrary((await loadLibrary()).filter(attachable));
    } catch {
      setLibraryFailed(true);
    }
  };

  // Files from this device go to the library first, then onto the request like anything else in it. Someone may be
  // writing meanwhile, so each is added to what is in the box by then.
  const latest = useRef(value);
  latest.current = value;
  const files = useSendFiles(upload, (item) => {
    latest.current = { ...latest.current, attachments: [...latest.current.attachments, item] };
    onChange(latest.current);
  });
  const addFiles = (given: File[]) => {
    setPicking(false);
    localRef.current?.focus();
    void files.add(given);
  };
  const uploading = files.sending.length > 0;
  const dropping = useFileDrop(formRef, upload ? addFiles : guest ? () => guest.signIn() : null);

  const [casting, setCasting] = useState(false);
  const [characters, setCharacters] = useState<Character[] | null>(null);
  const [charactersFailed, setCharactersFailed] = useState(false);

  const openCasting = async () => {
    if (!loadCharacters) return guest?.signIn();
    setCasting(true);
    setCharactersFailed(false);
    try {
      setCharacters(await loadCharacters());
    } catch {
      setCharactersFailed(true);
    }
  };

  // A character is put on screen by starting the shot from their portrait, so the request becomes
  // image-to-video when the network offers it.
  const cast = (character: Character) => {
    const imageToVideo = offerings.some((offering) => offering.app === "image-to-video");
    onChange({ ...value, cast: { slug: character.slug, name: character.name, image: character.image }, app: imageToVideo ? "image-to-video" : value.app });
    setCasting(false);
    localRef.current?.focus();
  };

  const toggleAttachment = (item: MediaItem) => {
    const attached = value.attachments.some((entry) => entry.id === item.id);
    onChange({ ...value, attachments: attached ? value.attachments.filter((entry) => entry.id !== item.id) : [...value.attachments, item] });
  };
  const localRef = useRef<HTMLTextAreaElement | null>(null);
  const needsModel = value.attachments.length === 0 && !value.cast && !/https?:\/\/\S+/.test(value.prompt);
  const canSend = (value.prompt.trim().length > 0 || value.attachments.length > 0) && !(chatUnavailable && needsModel) && held === null && !uploading;
  const showVideoParams = value.app !== null && isVideoApp(value.app);

  useEffect(() => {
    const element = localRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 220)}px`;
  }, [value.prompt]);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!canSend) return;
    files.clearProblem();
    void onSubmit(value);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (sendsOn({ key: event.key, shiftKey: event.shiftKey, metaKey: event.metaKey, ctrlKey: event.ctrlKey, isComposing: event.nativeEvent.isComposing }, enterSends)) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <motion.form
      layout
      ref={formRef}
      data-composer
      onSubmit={submit}
      transition={{ layout: { duration: 0.32, ease: EASE_OUT_EXPO } }}
      className="relative w-full rounded-media border border-input bg-card p-2 shadow-float transition-[border-color] duration-200 focus-within:border-foreground/30"
    >
      {value.attachments.length > 0 || uploading || value.cast ? (
        <motion.ul layout="position" className="mb-1 flex flex-wrap items-end gap-1.5">
          {/* One list, so that a file's picture stays as it is when it reaches the library. */}
          {[
            ...value.attachments.map((item) => {
              const file = files.sent[item.id];
              return (
                <Attached key={file ? `file-${file.id}` : item.id} title={item.title} onRemove={() => toggleAttachment(item)}>
                  {file ? <FileStill file={file} /> : <MediaStill image={item.image} video={item.video} artwork={item.artwork} still eager />}
                </Attached>
              );
            }),
            ...files.sending.map((file) => (
              <Attached key={`file-${file.id}`} title={file.name} sending onRemove={() => files.remove(file)}>
                <FileStill file={file} />
              </Attached>
            )),
          ]}
          {value.cast ? (
            <li className="inline-flex h-9 items-center gap-2 rounded-tool bg-secondary pl-1.5 pr-1 text-caption font-medium text-secondary-foreground">
              <span className="relative size-6 shrink-0 overflow-hidden rounded-[5px] bg-muted">
                {value.cast.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a small, already-cached portrait
                  <img src={value.cast.image} alt="" className="size-full object-cover" />
                ) : (
                  <span aria-hidden className="flex size-full items-center justify-center text-[11px]">{value.cast.name.charAt(0)}</span>
                )}
              </span>
              <span className="max-w-[180px] truncate">With {value.cast.name}</span>
              <button type="button" aria-label={`Take ${value.cast.name} out`} onClick={() => onChange({ ...value, cast: null, app: value.app === "image-to-video" ? null : value.app })} className="inline-flex size-7 items-center justify-center rounded-[6px] text-muted-foreground hover:bg-hover hover:text-foreground">
                <X className="size-3.5" />
              </button>
            </li>
          ) : null}
        </motion.ul>
      ) : null}
      <motion.textarea
        layout="position"
        ref={(element) => {
          localRef.current = element;
          if (typeof textareaRef === "function") textareaRef(element);
          else if (textareaRef) textareaRef.current = element;
        }}
        value={value.prompt}
        onChange={(event) => onChange({ ...value, prompt: event.target.value })}
        onKeyDown={onKeyDown}
        rows={compact ? 1 : 2}
        aria-label="Describe what you want to make"
        placeholder={value.cast ? `Put ${value.cast.name} in a scene: where, doing what, in what light…` : placeholder}
        className={cn(
          "block max-h-[220px] w-full resize-none bg-transparent px-2.5 pt-2 text-[17px] leading-[1.5] text-foreground outline-none placeholder:text-subtle-foreground",
          compact ? "min-h-[34px]" : "min-h-[60px]",
        )}
      />
      {chatUnavailable && needsModel ? (
        <p role="status" className="px-2.5 pb-1 pt-1 text-caption text-muted-foreground">
          Chat isn’t available right now, because no language model is being offered. Reload the page to check again.
        </p>
      ) : null}
      {files.problem ? <p role="alert" className="px-2.5 pb-1 pt-1 text-caption text-destructive">{files.problem}</p> : null}
      <motion.div layout="position" className="mt-1.5 flex items-center gap-0.5">
        {loadLibrary || guest ? (
        <button
          type="button"
          onClick={openPicker}
          aria-label="Attach a photo or video"
          className={TOOL}
        >
          <Plus className="size-[18px]" strokeWidth={1.6} />
        </button>
        ) : null}
        {loadCharacters || guest?.characters ? (
          <button
            type="button"
            onClick={openCasting}
            aria-label="Put a character in it"
            aria-pressed={value.cast !== null}
            className={cn(TOOL, "aria-pressed:text-foreground")}
          >
            <UserRound className="size-[18px]" strokeWidth={1.6} />
          </button>
        ) : null}
        <AgentModelPicker models={agentModels} value={value.model} onValueChange={(model) => onChange({ ...value, model })} />
        <AnimatePresence initial={false}>
          {showVideoParams ? (
            <motion.div
              key="video-params"
              initial={{ opacity: 0, x: -8, filter: "blur(4px)" }}
              animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, x: -6, filter: "blur(2px)", transition: { duration: 0.15 } }}
              transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
              className="flex items-center gap-1"
            >
              <Chip
                aria-label={`Aspect ratio ${value.aspect}. Press to change.`}
                onClick={() => onChange({ ...value, aspect: cycle(ASPECTS, value.aspect) })}
                className="rounded-tool font-mono"
              >
                {value.aspect}
              </Chip>
              <Chip
                aria-label={`Duration ${value.durationSeconds} seconds. Press to change.`}
                onClick={() => onChange({ ...value, durationSeconds: cycle(DURATIONS, value.durationSeconds) })}
                className="rounded-tool font-mono"
              >
                {value.durationSeconds}s
              </Chip>
            </motion.div>
          ) : null}
        </AnimatePresence>
        <div className="ml-auto flex items-center gap-1">
          {held !== null || uploading ? <span role={held === null ? undefined : "status"} className="animate-[fade-in_360ms_var(--ease-out-expo)] whitespace-nowrap px-2 text-caption text-muted-foreground">{held ?? "Uploading…"}</span> : null}
          <button
            type="submit"
            aria-label="Send"
            disabled={!canSend}
            className={cn(
              "inline-flex size-10 items-center justify-center rounded-tool transition-[background-color,color,transform] duration-200 ease-out-expo active:scale-[0.92] md:size-9",
              canSend ? "bg-primary text-primary-foreground" : "bg-active text-muted-foreground",
            )}
          >
            <ArrowUp className="size-[18px]" strokeWidth={2.25} />
          </button>
        </div>
      </motion.div>
      <div aria-hidden data-drop={dropping || undefined} className={cn("pointer-events-none absolute inset-0 rounded-[15px] bg-card p-2 transition-opacity duration-150", dropping ? "opacity-100" : "opacity-0")}>
        <div className="flex size-full items-center justify-center gap-2.5 rounded-tool border border-dashed border-foreground/40 text-body font-medium text-foreground">
          <ImagePlus className="size-[18px]" strokeWidth={1.6} />
          {upload ? "Drop a photo or video" : "Sign in to add a photo or video"}
        </div>
      </div>
      <Sheet open={picking} onOpenChange={setPicking} title="Attach a photo or video" description="The agent can watch a video and work from it, or start a shot from a picture.">
        {upload ? (
          <div className="mb-4">
            <input
              ref={fileRef}
              type="file"
              multiple
              accept={UPLOAD_TYPES.join(",")}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(event) => {
                addFiles([...(event.target.files ?? [])]);
                event.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-field border border-border bg-card text-body font-medium text-foreground transition-[background-color,transform] duration-200 ease-out-expo hover:bg-hover active:scale-[0.97]"
            >
              <Upload className="size-4" aria-hidden />
              Upload from this device
            </button>
            <p className="mt-4 text-caption font-medium text-muted-foreground">From your library</p>
          </div>
        ) : null}
        {libraryFailed ? (
          <p role="alert" className="text-body text-destructive">Your library didn't load. Close this and try again.</p>
        ) : library === null ? (
          <div className="grid grid-cols-3 gap-2" aria-busy>
            {Array.from({ length: 6 }, (_, index) => (
              <span key={index} className="aspect-video animate-breathe rounded-field bg-secondary" />
            ))}
          </div>
        ) : library.length === 0 ? (
          <p className="text-body text-muted-foreground">Nothing in your library yet. Shots you generate and files you upload are saved there.</p>
        ) : (
          <ul className="grid max-h-[50dvh] grid-cols-3 gap-2 overflow-y-auto">
            {library.map((item) => {
              const attached = value.attachments.some((entry) => entry.id === item.id);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-pressed={attached}
                    aria-label={item.title}
                    onClick={() => toggleAttachment(item)}
                    className={cn("relative block aspect-video w-full overflow-hidden rounded-field ring-1 ring-hairline transition-transform duration-200 active:scale-[0.97]", attached && "ring-2 ring-foreground")}
                  >
                    <MediaStill image={item.image} video={item.video} artwork={item.artwork} still />
                    <span className="absolute inset-x-1.5 bottom-1 truncate text-left text-[11px] font-medium text-white">{item.title}</span>
                    {attached ? (
                      <span className="absolute right-1.5 top-1.5 inline-flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Check className="size-3" strokeWidth={3} />
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Sheet>
      <Sheet open={casting} onOpenChange={setCasting} title="Put a character in it" description="Their portrait becomes the first frame, so they look like themselves in every shot.">
        {charactersFailed ? (
          <p role="alert" className="text-body text-destructive">Characters didn't load. Close this and try again.</p>
        ) : characters === null ? (
          <div className="grid grid-cols-3 gap-2" aria-busy>
            {Array.from({ length: 6 }, (_, index) => (
              <span key={index} className="aspect-[3/4] animate-breathe rounded-field bg-secondary" />
            ))}
          </div>
        ) : characters.length === 0 ? (
          <p className="text-body text-muted-foreground">No characters yet. Make one on the Characters page and it shows up here.</p>
        ) : (
          <ul className="grid max-h-[55dvh] grid-cols-3 gap-2 overflow-y-auto">
            {characters.map((character) => {
              const chosen = value.cast?.slug === character.slug;
              return (
                <li key={character.slug}>
                  <button
                    type="button"
                    aria-pressed={chosen}
                    aria-label={`Put ${character.name} in it`}
                    onClick={() => cast(character)}
                    className={cn("relative block aspect-[3/4] w-full overflow-hidden rounded-field ring-1 ring-hairline transition-transform duration-200 active:scale-[0.97]", chosen && "ring-2 ring-foreground")}
                  >
                    <CharacterPortrait character={character} still initialClassName="text-title" />
                    <span aria-hidden className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/70 to-transparent" />
                    <span className="absolute inset-x-2 bottom-1.5 truncate text-left text-caption font-medium text-white">{character.name}</span>
                    {chosen ? (
                      <span className="absolute right-1.5 top-1.5 inline-flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Check className="size-3" strokeWidth={3} />
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Sheet>
    </motion.form>
  );
}
