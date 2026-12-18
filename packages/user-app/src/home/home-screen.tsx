"use client";

import type { AgentModel, Character, CharacterCast, MediaItem, Offering, PromptStarter } from "@livepeer/api-client/types";
import { Chip } from "@livepeer/ui";
import { Film, ImagePlay, Radio, ScanSearch, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Composer, type ComposerValue } from "./composer";
import { COMPOSER_DEFAULTS, emptyComposer, type ComposerDefaults } from "./composer-defaults";
import { AgentMark } from "../connect/agent-mark";
import { HomeBackdrop } from "./home-backdrop";
import { useLink } from "../shell/link";

export interface HomeScreenProps {
  starters: ReadonlyArray<PromptStarter>;
  offerings: ReadonlyArray<Offering>;
  /** The language models the agent can run on, for its model menu. */
  agentModels: ReadonlyArray<AgentModel>;
  /** No language model is on offer, so a request in words can't be answered. */
  chatUnavailable?: boolean;
  /** Hands the request to the next screen. */
  onSubmit: (value: ComposerValue) => void | Promise<void>;
  /** Footage behind the composer, from the instance config. */
  backdrop?: { video?: string | null; poster?: string | null; image?: string | null; aurora?: boolean };
  /** Absent for guests, who have no library. */
  loadLibrary?: () => Promise<MediaItem[]>;
  /** Absent for guests, and when the instance has characters switched off. */
  loadCharacters?: () => Promise<Character[]>;
  /** Sends a file from this device to the library. Absent for guests. */
  upload?: (file: File) => Promise<MediaItem>;
  /** For someone not signed in: the way in, and whether characters are on, so the composer still offers both. */
  guest?: { signIn: () => void; characters: boolean };
  /** A character already put on screen, arriving from their page. */
  cast?: CharacterCast | null;
  /** Whether agents can connect, which puts a line under the starting points saying so. */
  connect?: boolean;
  /** The shape and length the composer starts at, and what Enter does. The person's own, when they have any. */
  defaults?: ComposerDefaults;
}

const STARTER_ICONS: Record<string, LucideIcon> = {
  "make-video": Film,
  "animate-image": ImagePlay,
  "understand-video": ScanSearch,
  "restyle-live": Radio,
};

export function HomeScreen({ starters, offerings, agentModels, chatUnavailable = false, onSubmit, loadLibrary, loadCharacters, upload, guest, cast = null, backdrop, connect = false, defaults = COMPOSER_DEFAULTS }: HomeScreenProps) {
  const Link = useLink();
  const [empty] = useState(() => emptyComposer(defaults));
  const [value, setValue] = useState<ComposerValue>(() =>
    cast ? { ...empty, cast, app: offerings.some((offering) => offering.app === "image-to-video") ? "image-to-video" : null } : empty,
  );
  // The starting point being sent, so a second tap can't start a second conversation.
  const [starting, setStarting] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  // Arriving with a character cast, the next thing to do is describe the scene.
  const arrivedWithCast = cast !== null;
  useEffect(() => {
    if (arrivedWithCast) textareaRef.current?.focus();
  }, [arrivedWithCast]);
  const known = (app: string) => (offerings.some((offering) => offering.app === app) ? app : null);

  // A starting point is sent as it is: its name is the request, and the agent asks for the rest in the
  // conversation it opens. What is in the composer stays there.
  const start = async (entry: PromptStarter) => {
    setStarting(entry.id);
    try {
      await onSubmit({ ...empty, prompt: entry.label, app: known(entry.app), model: value.model, aspect: value.aspect, durationSeconds: value.durationSeconds });
    } finally {
      setStarting(null);
    }
  };

  return (
    <div className="relative flex flex-1 flex-col overflow-y-auto">
      <HomeBackdrop video={backdrop?.video ?? null} poster={backdrop?.poster ?? null} image={backdrop?.image ?? null} aurora={backdrop?.aurora ?? false} />
      <section className="relative mx-auto flex w-full max-w-[800px] flex-1 flex-col items-center justify-center px-4 pb-[14vh] pt-10 md:px-6">
        <h1 className="text-balance text-center text-[32px] font-semibold leading-[1.1] tracking-[-0.02em] text-foreground md:text-display">
          Direct anything.
        </h1>
        <p className="mt-3 max-w-[460px] text-balance text-center text-lead text-muted-foreground">
          Describe a scene and watch it play out. Then edit it, restyle it, or take it live.
        </p>

        <div className="mt-8 w-full">
          <Composer
            value={value}
            onChange={setValue}
            onSubmit={onSubmit}
            offerings={offerings}
            agentModels={agentModels}
            chatUnavailable={chatUnavailable}
            textareaRef={textareaRef}
            enterSends={defaults.enterSends}
            {...(loadLibrary ? { loadLibrary } : {})}
            {...(loadCharacters ? { loadCharacters } : {})}
            {...(upload ? { upload } : {})}
            {...(guest ? { guest } : {})}
          />
        </div>

        {/* One row, inside the composer's width; on a phone it swipes, running to the screen's edges. */}
        <div className="scrollbar-none -mx-4 mt-3 flex w-[calc(100%+2rem)] justify-center-safe gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:w-full md:px-0">
          {starters.map((entry) => {
            const Icon = STARTER_ICONS[entry.id] ?? Film;
            return (
              <Chip key={entry.id} disabled={starting !== null || chatUnavailable} onClick={() => void start(entry)} className="glass h-9 border-glass-edge px-3.5 text-body text-foreground/85 disabled:opacity-50">
                <Icon aria-hidden />
                {entry.label}
              </Chip>
            );
          })}
        </div>
        {connect ? (
          <p className="mt-6 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-caption text-muted-foreground">
            Or create from
            <span aria-hidden className="inline-flex items-center gap-1.5 px-0.5">{["Claude", "Grok Build", "ChatGPT"].map((name) => <AgentMark key={name} name={name} className="size-3.5" />)}</span>
            <Link href="/studio/connect" className="text-foreground/85 underline underline-offset-2 transition-colors hover:text-foreground">Claude, Grok Build and other agents</Link>
          </p>
        ) : null}
      </section>
    </div>
  );
}
