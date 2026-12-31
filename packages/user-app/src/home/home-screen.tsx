"use client";

import type { AgentModel, Character, CharacterCast, MediaItem, Offering, PromptStarter } from "@livepeer/api-client/types";
import { Chip, cn } from "@livepeer/ui";
import { Film, ImagePlay, Radio, ScanSearch, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Composer, type ComposerValue } from "./composer";
import { COMPOSER_DEFAULTS, emptyComposer, type ComposerDefaults } from "./composer-defaults";
import { OpeningChat, type OpenedFrom } from "../chat/opening-chat";
import { BoxCreature, useHouseBrand } from "../creature/creature";
import { HomeBackdrop } from "./home-backdrop";
import { HomeWords } from "./home-words";
import { PickUp } from "./pick-up";
import { usePresentsDoor, useSignInDoor, type SignInReason } from "../shell/sign-in-door";

export interface HomeScreenProps {
  starters: ReadonlyArray<PromptStarter>;
  offerings: ReadonlyArray<Offering>;
  /** The language models the agent can run on, for its model menu. */
  agentModels: ReadonlyArray<AgentModel>;
  /** No language model is on offer, so a request in words can't be answered. */
  chatUnavailable?: boolean;
  /** Starts the conversation and opens its page. The conversation is shown until then, and a failure brings this page back. */
  onSubmit: (value: ComposerValue) => void | Promise<void>;
  /** Footage behind the composer, from the instance config. */
  backdrop?: { video?: string | null; poster?: string | null; image?: string | null; aurora?: boolean; tint?: string | null };
  /** Absent for guests, who have no library. */
  loadLibrary?: () => Promise<MediaItem[]>;
  /** Absent for guests, and when the instance has characters switched off. */
  loadCharacters?: () => Promise<Character[]>;
  /** Sends a file from this device to the library. Absent for guests. */
  upload?: (file: File) => Promise<MediaItem>;
  /**
   * For someone not signed in: the way in, and whether characters are on, so the composer still offers both. With
   * `question`, a window over this page, asks them here.
   */
  guest?: { signIn: () => void; characters: boolean; question?: ReactNode };
  /** Told what is in the box while it might be lost: someone is being asked to sign in, or the gateway is gone. */
  keep?: (value: ComposerValue, reason: SignInReason | null) => void;
  /** What someone had written before they went to sign in. It is back in the box, and `send` sends it. */
  brought?: { value: Partial<ComposerValue>; send: boolean } | null;
  /** The gateway isn't answering, or has just come back. */
  trouble?: { name: string; state: "gone" | "back"; /** What else they can do meanwhile. */ instead?: ReactNode } | null;
  /** A character already put on screen, arriving from their page. */
  cast?: CharacterCast | null;
  /** Whose conversations on this device to offer the last of, to carry on with. Absent for a guest. */
  deviceAccount?: string | null;
  /** The shape and length the composer starts at, and what Enter does. The person's own, when they have any. */
  defaults?: ComposerDefaults;
}

/** Long enough to see that the words are back before they leave. */
const BROUGHT_MS = 650;

const STARTER_ICONS: Record<string, LucideIcon> = {
  "make-video": Film,
  "animate-image": ImagePlay,
  "understand-video": ScanSearch,
  "restyle-live": Radio,
};

export function HomeScreen({ starters, offerings, agentModels, chatUnavailable = false, onSubmit, loadLibrary, loadCharacters, upload, guest, keep, brought = null, trouble = null, cast = null, backdrop, deviceAccount = null, defaults = COMPOSER_DEFAULTS }: HomeScreenProps) {
  const house = useHouseBrand();
  const [empty] = useState(() => emptyComposer(defaults));
  const [value, setValue] = useState<ComposerValue>(() =>
    cast ? { ...empty, cast, app: offerings.some((offering) => offering.app === "image-to-video") ? "image-to-video" : null } : empty,
  );
  // What was sent, while its conversation opens in place of this page.
  const [sent, setSent] = useState<ComposerValue | null>(null);
  const [failed, setFailed] = useState(false);
  // Where the words and the creature were when they were sent, for the conversation to take them from.
  const [from, setFrom] = useState<OpenedFrom | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const door = useSignInDoor();
  const question = guest?.question ?? null;
  usePresentsDoor(question !== null);
  const asking = question === null ? null : (door?.asking ?? null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  // Arriving with a character cast, the next thing to do is describe the scene.
  const arrivedWithCast = cast !== null;
  useEffect(() => {
    if (arrivedWithCast) textareaRef.current?.focus();
  }, [arrivedWithCast]);
  const known = (app: string) => (offerings.some((offering) => offering.app === app) ? app : null);

  const gone = trouble?.state === "gone";
  useEffect(() => {
    if (asking || gone) keep?.(value, asking);
  }, [asking, gone, keep, value]);
  // What failed while it was gone is explained by that, and can be sent now.
  useEffect(() => {
    if (!gone) return;
    return () => setFailed(false);
  }, [gone]);

  const send = async (input: ComposerValue) => {
    // A guest is on the way to signing in, and has no conversation to open.
    if (guest) {
      if (question === null || !door) return onSubmit(input);
      setValue(input);
      return door.ask("send");
    }
    setFailed(false);
    const words = textareaRef.current?.getBoundingClientRect();
    setFrom(words ? { words, creature: boxRef.current?.querySelector("[data-creature-box]")?.getBoundingClientRect() ?? null } : null);
    setSent(input);
    try {
      await onSubmit(input);
    } catch (cause) {
      setSent(null);
      setFailed(true);
      // Someone whose sign-in ended is sent to sign in by what is thrown.
      throw cause;
    }
  };

  const sendBrought = useRef(send);
  useEffect(() => {
    sendBrought.current = send;
  });
  useEffect(() => {
    if (!brought) return;
    const back = { ...empty, ...brought.value };
    setValue(back);
    if (!brought.send) return;
    const leaving = setTimeout(() => void sendBrought.current(back), BROUGHT_MS);
    return () => clearTimeout(leaving);
  }, [brought, empty]);

  // A starting point is sent as it is: its name is the request, and the agent asks for the rest in the
  // conversation it opens. What is in the composer stays there.
  const start = (entry: PromptStarter) =>
    send({ ...empty, prompt: entry.label, app: known(entry.app), model: value.model, aspect: value.aspect, durationSeconds: value.durationSeconds });

  const sources = { ...(loadLibrary ? { loadLibrary } : {}), ...(loadCharacters ? { loadCharacters } : {}), ...(upload ? { upload } : {}) };
  if (sent) return <OpeningChat sent={sent} from={from} empty={empty} offerings={offerings} agentModels={agentModels} sources={sources} />;

  return (
    <div className="relative flex flex-1 flex-col overflow-y-auto">
      <HomeBackdrop video={backdrop?.video ?? null} poster={backdrop?.poster ?? null} image={backdrop?.image ?? null} aurora={backdrop?.aurora ?? false} tint={gone ? null : (backdrop?.tint ?? null)} lights={gone ? "out" : "up"} lit={gone ? 0 : Math.min(1, value.prompt.length / 46)} />
      <HomeWords {...(gone ? { lines: { title: `${trouble.name} isn’t answering`, under: "Studio keeps trying. Your words are safe." } } : {})}>
        <div ref={boxRef} className={cn("relative mt-12 w-full rounded-media md:mt-10", trouble?.state === "back" && "animate-settle")}>
          {house ? <BoxCreature letters={value.prompt.length} /> : null}
          <Composer
            value={value}
            onChange={setValue}
            onSubmit={send}
            offerings={offerings}
            agentModels={agentModels}
            chatUnavailable={chatUnavailable}
            textareaRef={textareaRef}
            enterSends={defaults.enterSends}
            {...sources}
            held={gone ? "Trying again" : null}
            {...(guest ? { guest: { characters: guest.characters, signIn: question !== null && door ? () => door.ask("enter") : guest.signIn } } : {})}
          />
          {gone ? <span aria-hidden className="pointer-events-none absolute inset-x-4 bottom-0 h-px animate-breathe bg-gradient-to-r from-transparent via-foreground to-transparent" /> : null}
        </div>

        {gone && trouble.instead ? <div className="mt-4">{trouble.instead}</div> : null}
        {failed && !gone ? (
          <p role="alert" className="mt-3 text-center text-caption text-destructive">
            That message didn’t send. Try again.
          </p>
        ) : null}

        {trouble?.state === "back" || (brought && !brought.send && !guest && !trouble) ? (
          <p role="status" className="mt-3 animate-[fade-in_360ms_var(--ease-out-expo)] text-center text-caption text-muted-foreground">
            {trouble?.state === "back" ? `${trouble.name} is back` : brought?.value.prompt ? "You’re in. Your words are still here." : "You’re in."}
          </p>
        ) : null}

        <div inert={gone} className={cn("relative flex w-full flex-col items-center transition-opacity duration-300", gone && "opacity-0")}>
        {/* One row, inside the composer's width; on a phone it swipes, running to the screen's edges. */}
        <div className="scrollbar-none -mx-4 mt-3.5 flex w-[calc(100%+2rem)] justify-center-safe gap-2 overflow-x-auto px-4 py-1">
          {starters.map((entry) => {
            const Icon = STARTER_ICONS[entry.id] ?? Film;
            return (
              <Chip key={entry.id} disabled={chatUnavailable} onClick={() => void start(entry)} className="h-[38px] gap-2 border-input bg-panel text-[14.5px] font-normal text-foreground/85 hover:border-foreground/30 hover:bg-panel disabled:opacity-50 [&_svg]:size-4">
                <Icon aria-hidden />
                {entry.label}
              </Chip>
            );
          })}
        </div>
        {deviceAccount ? <PickUp account={deviceAccount} /> : null}
        {/* The floor begins where this ends, under the way back. */}
        <span aria-hidden data-floor-edge className={cn("pointer-events-none absolute top-full", deviceAccount ? "h-24 [@media(max-height:620px)]:h-[70px]" : "h-8")} />
        </div>
      </HomeWords>
      {question}
    </div>
  );
}
