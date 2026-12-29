"use client";

import type { AgentMessage, ConversationSummary, FoundRow, Offer } from "@livepeer/api-client/types";
import { makes } from "@livepeer/api-client/makes";
import { Button, EASE_OUT_EXPO, MakesIcon, Popover, PopoverContent, PopoverTrigger, cn } from "@livepeer/ui";
import { ArrowUp, Check, ChevronDown, Clapperboard, ExternalLink, HeartPulse, Maximize2, ReceiptText, SquarePen, Trash2, Activity, Wallet, X, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { When } from "../components/when";
import { useChat, type ChatState } from "./chat-state";

const IDEAS: ReadonlyArray<{ ask: string; icon: LucideIcon }> = [
  { ask: "Why did jobs fail this week?", icon: Activity },
  { ask: "Who spent the most this week?", icon: ReceiptText },
  { ask: "How much is left in Funding?", icon: Wallet },
  { ask: "Is everything running well?", icon: HeartPulse },
  { ask: "Make a video of a sailboat at golden hour", icon: Clapperboard },
];
const YES = "Yes, make it.";
const LONGEST = 2000;

const ROUND = "inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-[background-color,color,transform] duration-150 hover:bg-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.92] [&_svg]:size-[17px]";
const RISE = { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.36, ease: EASE_OUT_EXPO } } as const;

function Spinner() {
  return <span aria-hidden className="size-3.5 shrink-0 animate-spin rounded-full border-2 border-hairline border-t-foreground motion-reduce:[animation-duration:2.4s]" />;
}

/** One thing that was read for the answer. What it covered is a press away. */
function Read({ title, detail }: { title: string; detail: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="text-[13px] text-muted-foreground">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-7 items-center gap-2 rounded-full outline-none transition-colors hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring">
        <Check aria-hidden className="size-3.5" />
        {title}
        <ChevronDown aria-hidden className={cn("size-3.5 transition-transform duration-200", open && "rotate-180")} />
      </button>
      {open ? <p className="pb-1 pl-[22px]">{detail}</p> : null}
    </div>
  );
}

function Rows({ rows }: { rows: ReadonlyArray<FoundRow> }) {
  return (
    <motion.ul {...RISE} className="divide-y divide-hairline overflow-hidden rounded-card border border-hairline bg-card text-[13px]">
      {rows.map((row, index) => (
        <li key={index} className="flex min-h-11 items-center gap-3 px-4 py-2">
          {row.app ? <MakesIcon makes={makes(row.app)} /> : null}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-foreground">{row.label}</span>
            {row.note ? <span className="block text-[12px] text-muted-foreground">{row.note}</span> : null}
          </span>
          <span className="shrink-0 tabular-nums text-muted-foreground">{row.value}</span>
        </li>
      ))}
    </motion.ul>
  );
}

/** Something that would cost the person money: what it is, its price, and a yes or a change. */
function OfferCard({ offer, onYes, onChange }: { offer: Offer; onYes: () => void; onChange: () => void }) {
  return (
    <motion.section {...RISE} aria-label={offer.kind === "image" ? "A picture to make" : "A video to make"} className="rounded-card border border-hairline bg-card p-4">
      <p className="text-[15px] font-semibold leading-[22px] text-foreground">{offer.prompt}</p>
      <p className="mt-1 text-[13px] text-muted-foreground">
        {offer.kind === "image" ? "Picture" : "Video"}, {offer.spec}. Paid from your own budget.
      </p>
      <div className="mt-4 flex flex-wrap justify-end gap-2 max-md:[&>button]:flex-1">
        <Button onClick={onChange}>Change it</Button>
        <Button variant="primary" onClick={onYes}>
          Make it <span className="font-normal opacity-70">{offer.price}</span>
        </Button>
      </div>
    </motion.section>
  );
}

function Answer({ message, last, chat, onChange }: { message: AgentMessage; last: boolean; chat: ChatState; onChange: () => void }) {
  const read = message.steps.filter((step) => step.kind === "tool" && step.app === null && step.state === "done");
  const running = message.steps.find((step) => step.state === "running");
  const made = message.generation_ids.flatMap((id) => chat.generations[id] ?? []);
  const kept = made.some((generation) => generation.state === "succeeded");
  const offer = last ? message.offer : undefined;
  return (
    <div className="flex flex-col gap-3">
      {message.state === "working" ? (
        <p className="flex min-h-7 items-center gap-2 text-[13px] text-muted-foreground">
          <Spinner />
          {running && running.kind === "tool" ? running.title : "Thinking"}
        </p>
      ) : read.length > 0 ? (
        <div>{read.map((step) => <Read key={step.id} title={step.title} detail={step.detail} />)}</div>
      ) : null}
      {offer ? (
        <OfferCard offer={offer} onYes={() => chat.send(YES)} onChange={onChange} />
      ) : message.text ? (
        <motion.p {...RISE} className="whitespace-pre-wrap text-[15px] leading-6 text-foreground [overflow-wrap:anywhere]">{message.text}</motion.p>
      ) : null}
      {message.found && message.found.rows.length > 0 ? <Rows rows={message.found.rows} /> : null}
      {made.map((generation) => <div key={generation.id} className="max-w-[520px]">{chat.tile(generation)}</div>)}
      {kept && chat.library ? (
        <div className="flex max-w-[520px] flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
          <p className="mr-auto">Saved to your Library</p>
          <Button size="sm" asChild>
            <a href={chat.library}><ExternalLink aria-hidden className="size-3.5" />Open in Studio</a>
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function Said({ children }: { children: ReactNode }) {
  return (
    <motion.p {...RISE} className="ml-auto mt-3 max-w-[82%] whitespace-pre-wrap rounded-[20px] rounded-br-[6px] bg-secondary px-4 py-2.5 text-[15px] leading-[22px] text-secondary-foreground [overflow-wrap:anywhere]">
      {children}
    </motion.p>
  );
}

/** The chat's name, which opens the ones before it. */
function Earlier({ chat, small }: { chat: ChatState; small: boolean }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<ConversationSummary[] | "failed" | null>(null);
  const { earlier } = chat;
  useEffect(() => {
    if (!open) return;
    let gone = false;
    earlier().then((found) => !gone && setList(found), () => !gone && setList("failed"));
    return () => {
      gone = true;
    };
  }, [open, earlier]);
  const Name = small ? "h2" : "h1";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`${chat.conversation?.title ?? "Chat"}. Earlier chats`} className="-ml-2.5 flex min-w-0 items-center gap-1.5 rounded-full px-2.5 py-1 outline-none transition-colors hover:bg-hover focus-visible:ring-1 focus-visible:ring-ring">
          <Name className={cn("truncate font-semibold tracking-[-0.01em]", small ? "text-[15px] leading-6" : "text-[20px] leading-7")}>{chat.conversation?.title ?? "Chat"}</Name>
          <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[320px] max-w-[calc(100vw-32px)] p-1.5">
        {list === null ? (
          <p className="px-3 py-2.5 text-[13px] text-muted-foreground">Looking for earlier chats…</p>
        ) : list === "failed" ? (
          <p role="alert" className="px-3 py-2.5 text-[13px] text-destructive">Earlier chats couldn’t be read. Close this and open it again.</p>
        ) : list.length === 0 ? (
          <p className="px-3 py-2.5 text-[13px] text-muted-foreground">Your chats are kept here.</p>
        ) : (
          <ul aria-label="Earlier chats" className="max-h-[360px] overflow-y-auto">
            {list.map((entry) => (
              <li key={entry.id} className="group/chat flex items-center rounded-[14px] transition-colors focus-within:bg-hover hover:bg-hover">
                <button
                  type="button"
                  aria-current={entry.id === chat.conversation?.id || undefined}
                  onClick={() => {
                    chat.open(entry.id);
                    setOpen(false);
                  }}
                  className="min-w-0 flex-1 rounded-[14px] px-3 py-2 text-left text-[13px] outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <span className="block truncate font-medium text-foreground">{entry.title}</span>
                  <span className="block text-[12px] text-muted-foreground"><When at={entry.updated_at} /></span>
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${entry.title}`}
                  title="Delete"
                  onClick={() =>
                    void chat.remove(entry.id).then(
                      () => {
                        setList((current) => (Array.isArray(current) ? current.filter(({ id }) => id !== entry.id) : current));
                        if (entry.id === chat.conversation?.id) chat.fresh();
                      },
                      () => setList("failed"),
                    )
                  }
                  className={cn(ROUND, "mr-1 size-8 opacity-0 focus-visible:opacity-100 group-hover/chat:opacity-100 [@media(hover:none)]:opacity-100 [&_svg]:size-3.5")}
                >
                  <Trash2 aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

function Composer({ chat, words, setWords, field }: { chat: ChatState; words: string; setWords: (words: string) => void; field: React.RefObject<HTMLTextAreaElement | null> }) {
  const ready = words.trim() !== "" && !chat.busy;
  const submit = () => {
    if (!ready) return;
    chat.send(words);
    setWords("");
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="flex items-end gap-1.5 rounded-[28px] border border-hairline bg-card p-2 transition-colors focus-within:border-input"
    >
      {/* As tall as what is written in it. A field under 16px would make a phone zoom in. */}
      <textarea
        ref={field}
        rows={1}
        value={words}
        maxLength={LONGEST}
        aria-label="Message"
        placeholder="Ask, or make a video"
        onChange={(event) => setWords(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          submit();
        }}
        className="max-h-[140px] min-h-10 flex-1 resize-none bg-transparent px-3 py-2 text-[16px] leading-6 text-foreground outline-none [field-sizing:content] placeholder:text-subtle-foreground"
      />
      <button type="submit" aria-label="Send" disabled={!ready} className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground outline-none transition-[background-color,color,transform] duration-150 enabled:active:scale-[0.92] focus-visible:ring-1 focus-visible:ring-ring disabled:bg-hover disabled:text-subtle-foreground">
        <ArrowUp aria-hidden className="size-[18px]" />
      </button>
    </form>
  );
}

/** The chat, as a page or beside one. It is the same conversation in both. */
export function Chat({ beside = false }: { beside?: boolean }) {
  const chat = useChat();
  const [words, setWords] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const messages = chat?.conversation?.messages ?? [];
  const last = messages.at(-1);
  const made = chat ? Object.keys(chat.generations).length : 0;
  const moment = `${messages.length} ${last?.role === "agent" ? `${last.state} ${last.steps.length}` : ""} ${chat?.sending ?? ""} ${made}`;
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [moment]);
  useEffect(() => {
    // On a phone it would bring up the keyboard over what there is to ask.
    if (window.matchMedia("(hover: hover)").matches) field.current?.focus({ preventScroll: true });
  }, []);
  if (!chat) return null;

  const empty = messages.length === 0 && chat.sending === null && chat.opening === null;
  const ideas = beside && chat.ideas.length > 0 ? chat.ideas.map((ask) => ({ ask, icon: Activity as LucideIcon })) : IDEAS;
  const composer = <Composer chat={chat} words={words} setWords={setWords} field={field} />;
  const wrong = chat.error ? <p role="alert" className="mb-2 px-3 text-[13px] text-destructive">{chat.error}</p> : null;
  const hello = <p className={cn("font-semibold tracking-[-0.022em]", beside ? "mb-2 px-2 text-[22px] leading-[30px]" : "mb-5 text-[32px] leading-10 max-md:mb-2 max-md:px-2 max-md:text-[28px] max-md:leading-9")}>What do you need?</p>;
  const asks = (
    <ul className={beside ? "mb-3" : "mt-3 max-md:mb-3 max-md:mt-0"}>
      {ideas.map(({ ask, icon: Icon }) => (
        <li key={ask}>
          <button type="button" onClick={() => chat.send(ask)} className={cn("flex min-h-11 w-full items-center gap-3.5 rounded-[14px] text-left text-muted-foreground outline-none transition-colors hover:bg-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring", beside ? "px-2 text-[14px]" : "px-3.5 text-[15px] max-md:px-2")}>
            {beside ? null : <Icon aria-hidden className="size-[18px] shrink-0 text-subtle-foreground" strokeWidth={1.75} />}
            {ask}
          </button>
        </li>
      ))}
    </ul>
  );
  const pays = <p className="px-3.5 text-[12px] text-subtle-foreground max-md:mt-3 max-md:text-center md:mt-4">Answers are paid from Funding.</p>;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className={cn("flex shrink-0 items-center gap-1", beside ? "h-[60px] pl-5 pr-3" : "h-[68px] px-4 md:px-6")}>
        <Earlier chat={chat} small={beside} />
        <span className="ml-auto" />
        {empty ? null : (
          <button type="button" onClick={() => { chat.fresh(); field.current?.focus(); }} aria-label="New chat" title="New chat" className={ROUND}><SquarePen aria-hidden /></button>
        )}
        {beside ? (
          <>
            <button type="button" onClick={() => chat.go(chat.href)} aria-label="Open as a page" title="Open as a page" className={ROUND}><Maximize2 aria-hidden /></button>
            <button type="button" onClick={() => chat.setBeside(false)} aria-label="Close" title="Close" className={ROUND}><X aria-hidden /></button>
          </>
        ) : null}
      </header>
      {empty ? (
        <div className={cn("flex min-h-0 flex-1 flex-col overflow-y-auto", beside ? "px-3 pb-3" : "px-4 pb-4 md:px-6 md:pb-[88px]")}>
          {/* Beside a page and on a phone the field is at the bottom from the start, with what to ask above it. */}
          <div className={cn("mx-auto w-full max-w-[720px]", beside ? "mt-auto" : "mt-auto md:my-auto")}>
            {hello}
            {beside ? <>{asks}{wrong}{composer}</> : (
              <>
                <div className="md:hidden">{asks}</div>
                {wrong}
                {composer}
                <div className="hidden md:block">{asks}</div>
              </>
            )}
            {pays}
          </div>
        </div>
      ) : (
        <>
          <div ref={log} className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain", beside ? "px-4" : "px-4 md:px-6")}>
            <div role="log" aria-label="Conversation" className="mx-auto flex w-full max-w-[720px] flex-col gap-4 pb-7 pt-1">
              {messages.map((message) =>
                message.role === "user" ? (
                  <Said key={message.id}>{message.text}</Said>
                ) : (
                  <Answer key={message.id} message={message} last={message === last && chat.sending === null} chat={chat} onChange={() => { setWords(message.offer ? `Make a ${message.offer.kind === "image" ? "picture" : "video"} of ${message.offer.prompt}` : ""); field.current?.focus(); }} />
                ),
              )}
              {chat.sending !== null ? (
                <>
                  <Said>{chat.sending}</Said>
                  <p className="flex min-h-7 items-center gap-2 text-[13px] text-muted-foreground"><Spinner />Thinking</p>
                </>
              ) : null}
              {chat.opening === "reading" ? <p className="flex min-h-7 items-center gap-2 text-[13px] text-muted-foreground"><Spinner />Opening the chat</p> : null}
              {chat.opening === "missing" ? <p className="text-[15px] leading-6 text-muted-foreground">This chat isn’t here. It may have been deleted. Ask something to start a new one.</p> : null}
            </div>
          </div>
          <div className={cn("shrink-0", beside ? "px-3 pb-3" : "px-4 pb-4 md:px-6 md:pb-5")}>
            <div className="mx-auto w-full max-w-[720px]">{wrong}{composer}</div>
          </div>
        </>
      )}
    </div>
  );
}

/** The chat as a page. Its address names the conversation, so it can be come back to. */
export function ChatView({ id }: { id: string | null }) {
  const chat = useChat();
  const open = chat?.open;
  const current = chat?.conversation?.id ?? null;
  useEffect(() => {
    if (id && id !== current) open?.(id);
    // Only the address it was opened at. After that the address follows the chat.
  }, [id, open]);
  const settled = chat !== null && chat.opening === null;
  const first = useRef(true);
  useEffect(() => {
    // The one the address names is on its way.
    if (first.current && id && !current) {
      first.current = false;
      return;
    }
    first.current = false;
    if (chat && settled) window.history.replaceState(null, "", current ? `${chat.href}?chat=${encodeURIComponent(current)}` : chat.href);
  }, [settled, current]);
  return <Chat />;
}

/** The chat beside a page. */
export function ChatPanel() {
  return (
    <motion.aside
      aria-label="Chat"
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.36, ease: EASE_OUT_EXPO }}
      className="hidden w-[380px] shrink-0 py-2 pr-2 min-[1100px]:block xl:w-[408px]"
    >
      <div className="h-full overflow-hidden rounded-card bg-panel outline-1 outline-hairline">
        <Chat beside />
      </div>
    </motion.aside>
  );
}
