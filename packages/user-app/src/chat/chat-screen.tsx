"use client";

import type { AgentModel, AppModel, Character, Conversation, Generation, MediaItem, Offering, SendMessageInput, VideoMoment } from "@livepeer/api-client/types";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Composer, messageFrom, type ComposerValue } from "../home/composer";
import { COMPOSER_DEFAULTS, emptyComposer, type ComposerDefaults } from "../home/composer-defaults";
import { StageFloor, floorIsHere } from "../home/stage-floor";
import { AgentTurn } from "./agent-turn";
import { ChatFrame, NEXT_MESSAGE, SentMessage } from "./chat-frame";
import { historyOf, mergeConversation } from "./chat-history";
import { keepChat } from "./device-chats";
import { browserMemories } from "../memory/device-memories";
import { firstRemembered, recall, rememberFrom, type MemoryCalls, type MemoryChoices } from "../memory/device-memory";
import type { ResultReporting } from "../reporting/result-report";

export interface ChatScreenProps {
  conversation: Conversation;
  /** It was read a while ago: it is shown, and the instance is asked once for anything said since. */
  behind?: boolean;
  offerings: ReadonlyArray<Offering>;
  /** The language models the agent can run on, for its model menu. */
  agentModels: ReadonlyArray<AgentModel>;
  /** No language model is on offer, so a message in words can't be answered. */
  chatUnavailable?: boolean;
  /** The models behind the other apps, named in the agent's steps. */
  models: ReadonlyArray<AppModel>;
  getConversation: (id: string) => Promise<Conversation | null>;
  sendMessage: (id: string, input: SendMessageInput) => Promise<Conversation | null>;
  getGeneration: (id: string) => Promise<Generation | null>;
  /** Cancels a generation that is still waiting. Left out, a waiting tile has no Cancel. */
  cancelGeneration?: (id: string) => Promise<{ generation: Generation } | { refused: string } | null>;
  onOpenInStudio: (generation: Generation) => void;
  /** Hand a moment the agent found to the studio. */
  onOpenMoment: (moment: VideoMoment) => void;
  loadLibrary: () => Promise<MediaItem[]>;
  /** Absent when the instance has characters switched off. */
  loadCharacters?: () => Promise<Character[]>;
  /** Sends a file from this device to the library. */
  upload: (file: File) => Promise<MediaItem>;
  /** Whose conversations on this device it belongs with: the person and the account. Absent keeps nothing here. */
  deviceAccount?: string;
  /** Generations this device kept with the conversation, shown without asking the instance again. */
  initialGenerations?: Record<string, Generation>;
  /** The shape and length the composer starts at, and what Enter does. The person's own, when they have any. */
  defaults?: ComposerDefaults;
  /** How something the agent made is reported. */
  reporting?: ResultReporting;
  /**
   * What this device remembers across conversations (`docs/memory.md`): the person's choices, and how the
   * instance is asked to write a memory and make its vector. Absent, nothing is remembered or recalled.
   */
  memory?: MemoryChoices & MemoryCalls;
}

const POLL_MS = 700;

export function ChatScreen({ conversation: initial, behind = false, offerings, agentModels, chatUnavailable = false, models, getConversation, sendMessage, getGeneration, cancelGeneration, onOpenInStudio, onOpenMoment, loadLibrary, loadCharacters, upload, deviceAccount, initialGenerations, defaults = COMPOSER_DEFAULTS, reporting, memory }: ChatScreenProps) {
  const [empty] = useState(() => emptyComposer(defaults));
  const [conversation, setConversation] = useState(initial);
  // Steps name the model that did each piece of work, the agent's own model included.
  const stepModels = useMemo<AppModel[]>(
    () => [...models, ...agentModels.map(({ app, model, context_tokens }) => ({ app, model, context_tokens }))],
    [models, agentModels],
  );
  const [generations, setGenerations] = useState<Record<string, Generation>>(initialGenerations ?? {});
  // Generations the instance no longer has, such as one made before it forgot the conversation: not asked about again.
  const [missing, setMissing] = useState<ReadonlySet<string>>(() => new Set());
  // A conversation carries on as it was: the same model runs the agent, and a cast character stays
  // cast so the next message can direct them further.
  const [value, setValue] = useState<ComposerValue>(() => {
    const last = initial.messages.findLast((message) => message.role === "user");
    return last?.role === "user" ? { ...empty, cast: last.cast, model: last.agent_model } : empty;
  });
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const calls = useRef({ getConversation, getGeneration });
  calls.current = { getConversation, getGeneration };

  const generationIds = useMemo(
    () => conversation.messages.flatMap((message) => (message.role === "agent" ? message.generation_ids : [])),
    [conversation.messages],
  );
  const working = conversation.messages.some((message) => message.role === "agent" && message.state === "working");
  const rendering = generationIds.some((id) => {
    if (missing.has(id)) return false;
    const state = generations[id]?.state;
    return state !== "succeeded" && state !== "failed";
  });

  useEffect(() => {
    if (!working && !rendering) return;
    let cancelled = false;
    const tick = async () => {
      const [next, updates] = await Promise.all([
        working ? calls.current.getConversation(conversation.id) : null,
        Promise.all(generationIds.map((id) => (missing.has(id) || generations[id]?.state === "succeeded" || generations[id]?.state === "failed" ? Promise.resolve(generations[id] ?? null) : calls.current.getGeneration(id)))),
      ]);
      if (cancelled) return;
      if (next) setConversation((current) => mergeConversation(current, next));
      setGenerations((current) => {
        const merged = { ...current };
        for (const update of updates) if (update) merged[update.id] = update;
        return merged;
      });
      const gone = generationIds.filter((_id, index) => !updates[index]);
      if (gone.length > 0) setMissing((current) => new Set([...current, ...gone]));
    };
    const timer = setInterval(tick, POLL_MS);
    void tick();
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [working, rendering, conversation.id, generationIds]);

  // What has been sent or read since it opened is newer than this answer, which is then left alone.
  useEffect(() => {
    if (!behind) return;
    let gone = false;
    calls.current
      .getConversation(initial.id)
      .then((latest) => {
        if (latest && !gone) setConversation((current) => (current === initial ? mergeConversation(current, latest) : current));
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, []);

  // What this device kept of a finished one may be behind what the instance knows: a cost settled or given
  // back, or the address its video plays from, which copies kept before videos could be played don't have.
  // Asked once as the conversation opens; what the instance no longer has stays as it was kept.
  useEffect(() => {
    let gone = false;
    const ended = Object.values(initialGenerations ?? {}).filter((generation) => generation.state === "failed" || generation.state === "succeeded");
    for (const { id } of ended) {
      void calls.current
        .getGeneration(id)
        .then((latest) => {
          if (latest && !gone) setGenerations((current) => ({ ...current, [id]: latest }));
        })
        .catch(() => undefined);
    }
    return () => {
      gone = true;
    };
  }, []);

  const cancel = useMemo(
    () =>
      cancelGeneration
        ? async (target: Generation) => {
            const outcome = await cancelGeneration(target.id);
            // One that started in the meantime is read again, and shows as being made.
            const latest = outcome && "generation" in outcome ? outcome.generation : await calls.current.getGeneration(target.id);
            if (latest) setGenerations((current) => ({ ...current, [latest.id]: latest }));
          }
        : undefined,
    [cancelGeneration],
  );

  // This device keeps the conversation, so it can be opened again after the instance has forgotten it.
  useEffect(() => {
    if (deviceAccount && !working) void keepChat(deviceAccount, conversation, generations);
  }, [deviceAccount, working, conversation, generations]);

  // Memories are written from a conversation the person is in, as a reply lands, and never from one only opened to read.
  const wasWorking = useRef(false);
  const remembering = useRef(memory);
  remembering.current = memory;
  useEffect(() => {
    const landed = wasWorking.current && !working;
    wasWorking.current = working;
    const asked = remembering.current;
    if (!landed || !deviceAccount || !asked?.use || !asked.make) return;
    const reply = conversation.messages.findLast((message) => message.role === "agent");
    void rememberFrom(browserMemories, deviceAccount, conversation, asked)
      .then(async (kept) => {
        // The first time this device remembers anything, the reply it came from says so, once.
        if (reply && (await firstRemembered(browserMemories, deviceAccount, kept))) setRemembered({ messageId: reply.id, texts: kept.map((memory) => memory.text) });
      })
      .catch(() => undefined);
  }, [working, deviceAccount, conversation]);

  // Which memories went with which reply. The instance keeps no record of it, so this device's is the only one.
  const [remembered, setRemembered] = useState<{ messageId: string; texts: string[] } | null>(null);
  const [sent, setSent] = useState<Record<string, string[]>>({});
  useEffect(() => {
    if (deviceAccount) void browserMemories.sentIn(deviceAccount, initial.id).then(setSent, () => undefined);
  }, [deviceAccount, initial.id]);

  const count = conversation.messages.length;
  // The line that says a memory was made arrives after its reply, and is brought into view as a reply is.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [count, working, remembered]);

  const submit = useCallback(
    async (input: ComposerValue) => {
      setError(null);
      // The character stays cast for the next message, so a follow-up can direct them further.
      setValue({ ...input, prompt: "", attachments: [] });
      // What was said so far goes with the message, for an instance that has since forgotten the conversation.
      // So does what this device remembers that fits it. A device that can't read its memories sends none.
      const memories = deviceAccount && memory?.use ? await recall(browserMemories, deviceAccount, input.prompt, memory).catch(() => []) : [];
      const next = await sendMessage(conversation.id, { ...messageFrom(input), history: historyOf(conversation), ...(memories.length > 0 ? { memories } : {}) }).catch(() => null);
      if (next) {
        setConversation((current) => mergeConversation(current, next));
        const reply = next.messages.findLast((message) => message.role === "agent");
        if (deviceAccount && reply && memories.length > 0) {
          setSent((current) => ({ ...current, [reply.id]: memories }));
          void browserMemories.markSent(deviceAccount, next.id, reply.id, memories).catch(() => undefined);
        }
      } else {
        setError("That message didn’t send. Try again.");
        setValue(input);
      }
    },
    [conversation, sendMessage, deviceAccount, memory],
  );

  // Opened from the opening screen, its floor stays until the first shot is made from it, or there turns out to be none.
  const [opened] = useState(floorIsHere);
  const floor = opened && count <= 2 && working && generationIds.every((id) => !generations[id]);

  return (
    <ChatFrame
      behind={
        <AnimatePresence initial={false}>
          {floor ? (
            <motion.div key="floor" exit={{ opacity: 0 }} transition={{ duration: 0.4 }} className="pointer-events-none absolute inset-0">
              <StageFloor held />
            </motion.div>
          ) : null}
        </AnimatePresence>
      }
      foot={
        <>
          {error ? (
            <p role="alert" className="mb-2 px-2 text-caption text-destructive">
              {error}
            </p>
          ) : null}
          <Composer value={value} onChange={setValue} onSubmit={submit} offerings={offerings} agentModels={agentModels} chatUnavailable={chatUnavailable} placeholder={NEXT_MESSAGE} compact enterSends={defaults.enterSends} loadLibrary={loadLibrary} upload={upload} {...(loadCharacters ? { loadCharacters } : {})} />
        </>
      }
    >
      {conversation.messages.map((message, index) =>
        message.role === "user" ? (
          <SentMessage key={message.id} message={message} />
        ) : (
          <AgentTurn
            key={message.id}
            message={message}
            newest={index === conversation.messages.length - 1}
            generations={message.generation_ids.flatMap((id) => generations[id] ?? [])}
            models={stepModels}
            onOpenInStudio={onOpenInStudio}
            {...(cancel ? { onCancel: cancel } : {})}
            onOpenMoment={onOpenMoment}
            reporting={reporting}
            conversationId={conversation.id}
            asked={conversation.messages.slice(0, index).findLast((earlier) => earlier.role === "user")?.text ?? null}
            {...(sent[message.id] ? { told: sent[message.id] } : {})}
            {...(remembered?.messageId === message.id ? { remembered: remembered.texts } : {})}
          />
        ),
      )}
      <div ref={endRef} />
    </ChatFrame>
  );
}
