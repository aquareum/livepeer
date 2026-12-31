"use client";

import { isLeaving } from "@livepeer/ui";
import type { Conversation, ConversationSummary, Generation, Message } from "@livepeer/api-client/types";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import type { Week } from "./week";

/** A conversation, and what has been made in it as it stands now. */
export interface ChatRead {
  conversation: Conversation;
  generations: Generation[];
}

export interface ConsoleChatProps {
  /** Sends a message, in a new conversation when there is no id. `from` is the page's address. */
  ask: (id: string | null, text: string, from: string) => Promise<{ conversation: Conversation } | { refused: string }>;
  /** Null when there is no such conversation. */
  read: (id: string) => Promise<ChatRead | null>;
  /** The person's own, newest first. */
  earlier: () => Promise<ConversationSummary[]>;
  remove: (id: string) => Promise<void>;
  /** The last seven days of jobs, for the chat to draw. */
  recent: () => Promise<Week>;
  /** The chat's own page, and how it is opened. */
  href: string;
  go: (href: string) => void;
  /** Where one job is seen, given its id. */
  jobHref: (id: string) => string;
  /** Something made here, from waiting to finished. */
  tile: (generation: Generation) => ReactNode;
  /** Where what is made here is kept. Null where people have no Studio. */
  library: string | null;
  /** The file something made here became, and the name it is saved under. Null until there is one. */
  file: (generation: Generation) => { href: string; name: string } | null;
  /** The answers to a change the chat offers: make it, leave it, or send it to someone who may. */
  change: Readonly<Record<ChangeAnswer, (at: { chat: string; message: string }) => Promise<{ ok: true } | { ok: false; error: string }>>>;
}

export type ChangeAnswer = "make" | "decline" | "send";

export interface ChatState extends Omit<ConsoleChatProps, "ask" | "read" | "recent" | "change"> {
  conversation: Conversation | null;
  generations: Readonly<Record<string, Generation>>;
  /** What was just sent and hasn't come back yet. */
  sending: string | null;
  /** Whether an answer is on its way, so that nothing else is sent meanwhile. */
  busy: boolean;
  /** The last seven days, once they have been read. */
  week: Week | null;
  /** Reads them again. What is there stays until they come. */
  readWeek: () => void;
  /** An earlier conversation is being read, or couldn't be. */
  opening: "reading" | "missing" | null;
  error: string | null;
  /** The answer to a change that is on its way, and why the last one didn't go through. */
  pressed: { message: string; answer: ChangeAnswer; error: string | null } | null;
  /** Answers a change that a message offers. */
  press: (message: string, answer: ChangeAnswer) => void;
  /** Reads the conversation again, after something outside the chat changed it. */
  reread: () => void;
  send: (text: string) => void;
  open: (id: string) => void;
  fresh: () => void;
  /** Whether it is open beside a page. */
  beside: boolean;
  setBeside: (beside: boolean) => void;
  /** What to ask on the page it is beside. */
  ideas: ReadonlyArray<string>;
  setIdeas: (ideas: ReadonlyArray<string>) => void;
}

const Context = createContext<ChatState | null>(null);

/** The chat, or null for someone who doesn't run the instance. */
export const useChat = (): ChatState | null => useContext(Context);

/** How often an answer is looked for, and then what is being made. */
const ANSWER_MS = 700;
const MAKING_MS = 2500;
const LOST = "That didn’t send. Try again.";
const NONE: ReadonlyArray<string> = [];

const lastOf = (messages: ReadonlyArray<Message>): Message | undefined => messages.at(-1);

export function ChatProvider({ chat, pathname, children }: { chat: ConsoleChatProps | null; pathname: string; children: ReactNode }) {
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [generations, setGenerations] = useState<Record<string, Generation>>({});
  const [sending, setSending] = useState<string | null>(null);
  const [opening, setOpening] = useState<ChatState["opening"]>(null);
  const [error, setError] = useState<string | null>(null);
  const [pressed, setPressed] = useState<ChatState["pressed"]>(null);
  const [week, setWeek] = useState<Week | null>(null);
  const [beside, setBeside] = useState(false);
  const [ideas, setIdeas] = useState<ReadonlyArray<string>>(NONE);
  /** Counts the conversations shown, so an answer to one that was left is dropped. */
  const shown = useRef(0);
  const calls = useRef(chat);
  calls.current = chat;
  const at = useRef(pathname);
  at.current = pathname;

  const last = conversation && lastOf(conversation.messages);
  const answering = last?.role === "agent" && last.state === "working";
  const making = useMemo(() => (conversation?.messages ?? []).some((message) => message.role === "agent" && message.generation_ids.some((id) => !["succeeded", "failed"].includes(generations[id]?.state ?? ""))), [conversation, generations]);
  const id = conversation?.id ?? null;

  const take = useCallback((read: ChatRead) => {
    setConversation(read.conversation);
    setGenerations((current) => ({ ...current, ...Object.fromEntries(read.generations.map((generation) => [generation.id, generation])) }));
  }, []);

  useEffect(() => {
    if (!id || !(answering || making)) return;
    const turn = shown.current;
    let gone = false;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      const read = await calls.current?.read(id).catch(() => null);
      if (gone || turn !== shown.current) return;
      if (read) take(read);
      timer = setTimeout(look, answering ? ANSWER_MS : MAKING_MS);
    };
    timer = setTimeout(look, answering ? ANSWER_MS / 2 : 0);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [id, answering, making, take]);

  const reread = useCallback(async () => {
    if (!id) return;
    const turn = shown.current;
    const read = await calls.current?.read(id).catch(() => null);
    if (turn !== shown.current) return;
    if (read) take(read);
    setPressed((current) => (current?.error ? current : null));
  }, [id, take]);

  const press = useCallback(
    (message: string, answer: ChangeAnswer) => {
      if (!id || (pressed && !pressed.error)) return;
      const turn = shown.current;
      setPressed({ message, answer, error: null });
      void calls.current?.change[answer]({ chat: id, message })
        .catch((cause: unknown) => (isLeaving(cause) ? undefined : { ok: false as const, error: "That didn’t go through. Look at the page before trying again." }))
        // There is no answer to one that waits for its person to confirm it is them. It is read again once they have (`PausedChange`).
        .then((result: { ok: true } | { ok: false; error: string } | undefined) => {
          if (turn !== shown.current) return;
          if (result && !result.ok) setPressed({ message, answer, error: result.error });
          void reread();
        });
    },
    [id, pressed, reread],
  );

  const readWeek = useCallback(() => {
    // It is only drawn beside words that say the same, so one that can't be read is left out.
    void calls.current?.recent().then(setWeek, () => {});
  }, []);

  const fresh = useCallback(() => {
    shown.current += 1;
    setConversation(null);
    setSending(null);
    setOpening(null);
    setError(null);
    setPressed(null);
  }, []);

  const send = useCallback(
    (text: string) => {
      const words = text.trim();
      if (!words || sending !== null || answering) return;
      const turn = shown.current;
      setError(null);
      setOpening(null);
      setSending(words);
      void calls.current
        ?.ask(id, words, at.current)
        .catch(() => ({ refused: LOST }))
        .then((sent) => {
          if (turn !== shown.current) return;
          setSending(null);
          if ("refused" in sent) setError(sent.refused);
          else setConversation(sent.conversation);
        });
    },
    [id, sending, answering],
  );

  const open = useCallback(
    (wanted: string) => {
      fresh();
      const turn = shown.current;
      setOpening("reading");
      void calls.current
        ?.read(wanted)
        .catch(() => null)
        .then((read) => {
          if (turn !== shown.current) return;
          setOpening(read ? null : "missing");
          if (read) take(read);
        });
    },
    [fresh, take],
  );

  const value = useMemo<ChatState | null>(
    () => chat && { earlier: chat.earlier, remove: chat.remove, href: chat.href, go: chat.go, jobHref: chat.jobHref, tile: chat.tile, library: chat.library, file: chat.file, pressed, press, reread: () => void reread(), conversation, generations, sending, busy: sending !== null || answering, week, readWeek, opening, error, send, open, fresh, beside, setBeside, ideas, setIdeas },
    [chat, pressed, press, reread, conversation, generations, sending, answering, week, readWeek, opening, error, send, open, fresh, beside, ideas],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** The jobs the latest answer is about, while the chat is open beside the page. Null when there are none to point at. */
export function usePointedAt(): ReadonlySet<string> | null {
  const chat = useChat();
  const last = chat?.conversation && lastOf(chat.conversation.messages);
  const jobs = chat?.beside && last?.role === "agent" ? last.found?.jobs : undefined;
  return useMemo(() => (jobs && jobs.length > 0 ? new Set(jobs) : null), [jobs]);
}
