"use client";

import type { AgentModel, AppModel, Character, CharacterCast, Conversation, Generation, MediaItem, Offering, SendMessageInput, VideoMoment } from "@livepeer/api-client/types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Composer, messageFrom, type ComposerValue } from "../home/composer";
import { AgentTurn } from "./agent-turn";
import { historyOf, mergeConversation } from "./chat-history";
import { keepChat } from "./device-chats";

export interface ChatScreenProps {
  conversation: Conversation;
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
}

const POLL_MS = 700;

/** Who a message put on screen. */
function CastLabel({ cast }: { cast: CharacterCast }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-caption text-muted-foreground">
      {cast.image ? (
        // eslint-disable-next-line @next/next/no-img-element -- a small, already-cached portrait
        <img src={cast.image} alt="" className="size-5 rounded-full object-cover" />
      ) : null}
      With {cast.name}
    </span>
  );
}
const EMPTY: ComposerValue = { attachments: [], cast: null, prompt: "", app: null, model: null, aspect: "16:9", durationSeconds: 5 };

export function ChatScreen({ conversation: initial, offerings, agentModels, chatUnavailable = false, models, getConversation, sendMessage, getGeneration, cancelGeneration, onOpenInStudio, onOpenMoment, loadLibrary, loadCharacters, upload, deviceAccount, initialGenerations }: ChatScreenProps) {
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
    return last?.role === "user" ? { ...EMPTY, cast: last.cast, model: last.agent_model } : EMPTY;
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

  // What a failed one cost may have been settled, or given back, since this device kept it. Asked once as the
  // conversation opens; what the instance no longer has stays as it was kept.
  useEffect(() => {
    let gone = false;
    const failed = Object.values(initialGenerations ?? {}).filter((generation) => generation.state === "failed");
    for (const { id } of failed) {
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

  const count = conversation.messages.length;
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [count, working]);

  const submit = useCallback(
    async (input: ComposerValue) => {
      setError(null);
      // The character stays cast for the next message, so a follow-up can direct them further.
      setValue({ ...input, prompt: "", attachments: [] });
      // What was said so far goes with the message, for an instance that has since forgotten the conversation.
      const next = await sendMessage(conversation.id, { ...messageFrom(input), history: historyOf(conversation) }).catch(() => null);
      if (next) setConversation((current) => mergeConversation(current, next));
      else {
        setError("That message didn’t send. Try again.");
        setValue(input);
      }
    },
    [conversation, sendMessage],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[760px] flex-col gap-8 px-4 pb-10 pt-8 md:px-6">
          {conversation.messages.map((message) =>
            message.role === "user" ? (
              <div key={message.id} className="ml-auto flex max-w-[80%] flex-col items-end gap-1.5">
                {message.cast ? <CastLabel cast={message.cast} /> : null}
                <p className="whitespace-pre-wrap rounded-card bg-secondary px-4 py-2.5 text-lead text-secondary-foreground">{message.text}</p>
              </div>
            ) : (
              <AgentTurn
                key={message.id}
                message={message}
                generations={message.generation_ids.flatMap((id) => generations[id] ?? [])}
                models={stepModels}
                onOpenInStudio={onOpenInStudio}
                {...(cancel ? { onCancel: cancel } : {})}
                onOpenMoment={onOpenMoment}
              />
            ),
          )}
          <div ref={endRef} />
        </div>
      </div>
      <div className="mx-auto w-full max-w-[760px] px-4 pb-4 md:px-6 md:pb-6">
        {error ? (
          <p role="alert" className="mb-2 px-2 text-caption text-destructive">
            {error}
          </p>
        ) : null}
        <Composer voiceThread={{
          id: conversation.id,
          deviceHistory: historyOf(conversation),
          history: conversation.messages.filter(m => m.text).map(m => ({ role: m.role === "user" ? "user" : "assistant", content: m.text! })),
          replace: setConversation,
          append: (id, role, text) => setConversation(current => {
            if (current.messages.some(m => m.id === id)) return current;
            const created_at = new Date().toISOString();
            const message = role === "user"
              ? { id, role, text, created_at, cast: null, agent_model: null } as const
              : { id, role, text, created_at, state: "done" as const, steps: [], generation_ids: [], analysis: null, elapsed_ms: 0 };
            return { ...current, title: current.messages.length ? current.title : text.slice(0, 48), updated_at: created_at, messages: [...current.messages, message] };
          }),
        }} value={value} onChange={setValue} onSubmit={submit} offerings={offerings} agentModels={agentModels} chatUnavailable={chatUnavailable} placeholder="Ask for a change, or describe the next shot…" compact loadLibrary={loadLibrary} upload={upload} {...(loadCharacters ? { loadCharacters } : {})} />
      </div>
    </div>
  );
}
