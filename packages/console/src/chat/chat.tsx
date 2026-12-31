"use client";

import type { AgentMessage, ChangeOffer, ConversationSummary, Found, FoundLine, FoundRow, Offer, UpdateOffer } from "@livepeer/api-client/types";
import { makes } from "@livepeer/api-client/makes";
import { PROPOSALS } from "@livepeer/api-client/proposals";
import { BoxCreature, Button, Creature, EASE_OUT_EXPO, LAYOUT_SPRING, MakesIcon, Popover, PopoverContent, PopoverTrigger, cn, useCopied, useHouseBrand } from "@livepeer/ui";
import { ArrowDownToLine, ArrowRight, ArrowUp, ArrowUpRight, Check, ChevronDown, Clapperboard, Copy, Download, ExternalLink, HeartPulse, History, Maximize2, ReceiptText, SquarePen, Trash2, TriangleAlert, Activity, Wallet, X, type LucideIcon } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { CHANGE, sentence } from "../components/alert-row";
import { UpdateQuestion, UpdateStanding, useUpdating } from "../components/install-update";
import { Clock, When } from "../components/when";
import { useOperatorCan } from "../shell/role";
import { useChat, type ChangeAnswer, type ChatState } from "./chat-state";
import { Skyline, SkylineKey } from "./skyline";
import { todayWords, type Lit } from "./week";

interface Idea {
  ask: string;
  icon: LucideIcon;
  /** The squares of the week it is about. */
  lit: Lit;
}
const IDEAS: readonly [Idea, ...Idea[]] = [
  { ask: "Why did jobs fail this week?", icon: Activity, lit: "failed" },
  { ask: "Who spent the most this week?", icon: ReceiptText, lit: "top" },
  { ask: "Is everything running well?", icon: HeartPulse, lit: "now" },
  { ask: "How much is left in Funding?", icon: Wallet, lit: null },
  { ask: "Make a video of a sailboat at golden hour", icon: Clapperboard, lit: "video" },
];
/** What a page's own questions light. The rest light nothing. */
const litBy = (ask: string): Lit => (/fail/i.test(ask) ? "failed" : /waiting|running/i.test(ask) ? "now" : /who spent/i.test(ask) ? "top" : null);
/** What the field says when it is empty. It keeps still: what moves there looks like something typed. */
const HINT = "Ask about jobs or spending";
const YES = "Yes, make it.";
const LONGEST = 2000;

const ROUND = "inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-[background-color,color,transform] duration-150 hover:bg-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.92] [&_svg]:size-[17px]";
const RISE = { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.36, ease: EASE_OUT_EXPO } } as const;

/** Nine squares thinking it over. */
function Thinking({ children }: { children: string }) {
  const house = useHouseBrand();
  return (
    <p data-thinking className="flex min-h-7 items-center gap-2.5 text-[13px] text-muted-foreground">
      {house ? <Creature mood="read" className="-mt-1.5 text-foreground/70" /> : (
        <span aria-hidden className="grid shrink-0 grid-cols-3 gap-[2px]">
          {Array.from({ length: 9 }, (_, index) => (
            <span key={index} className="size-[4px] rounded-[1px] bg-foreground opacity-20 animate-[square-think_1.3s_ease-in-out_infinite]" style={{ animationDelay: `${((index % 3) + Math.floor(index / 3)) * 110}ms` }} />
          ))}
        </span>
      )}
      <span className="grid">
        <AnimatePresence initial={false}>
          <motion.span key={children} initial={{ opacity: 0, y: 7, filter: "blur(3px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -7, filter: "blur(3px)" }} transition={{ duration: 0.3, ease: EASE_OUT_EXPO }} className="col-start-1 row-start-1">{children}</motion.span>
        </AnimatePresence>
      </span>
    </p>
  );
}

/** An answer that comes in word by word as it lands, and is simply there when come back to. */
function Words({ text, arriving }: { text: string; arriving: boolean }) {
  const className = "whitespace-pre-wrap text-[15px] leading-6 text-foreground [overflow-wrap:anywhere]";
  if (!arriving) return <p className={className}>{text}</p>;
  const parts = text.split(/(?<=\s)/);
  const gap = Math.min(0.028, 0.9 / parts.length);
  return (
    <p className={className}>
      {parts.map((part, index) => (
        <motion.span key={index} initial={{ opacity: 0, filter: "blur(4px)" }} animate={{ opacity: 1, filter: "blur(0px)" }} transition={{ duration: 0.36, ease: EASE_OUT_EXPO, delay: index * gap }}>{part}</motion.span>
      ))}
    </p>
  );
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

const ROW = "flex min-h-11 items-center gap-3 px-4 py-2";
const PRESSED = "outline-none transition-colors hover:bg-hover focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring";

function Figure({ row }: { row: FoundRow }) {
  return (
    <>
      {row.app ? <MakesIcon makes={makes(row.app)} /> : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-foreground">{row.label}</span>
        {row.note ? <span className="block text-[12px] text-muted-foreground">{row.note}</span> : null}
      </span>
      <span className="shrink-0 tabular-nums text-muted-foreground">{row.value}</span>
    </>
  );
}

/** Something that went wrong, counted once. The lines it was written as are behind a press. */
function Wrong({ row, lines }: { row: FoundRow; lines: ReadonlyArray<FoundLine> }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn(ROW, PRESSED, "w-full rounded-[inherit] text-left")}>
        <TriangleAlert aria-hidden className="size-[18px] shrink-0 text-destructive" strokeWidth={1.75} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-foreground [overflow-wrap:anywhere]">{row.label}</span>
          {row.note ? <span className="block text-[12px] text-muted-foreground">{row.note}</span> : null}
        </span>
        <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")} />
      </button>
      {open ? (
        <ul className="flex flex-col gap-2 pb-4 pl-[46px] pr-4 pt-1.5 font-mono text-[12px] leading-[18px] text-muted-foreground max-md:pl-4">
          {lines.map(({ at, text }, index) => (
            <li key={index} className="flex gap-3 max-md:flex-col max-md:gap-0">
              <span className="w-[72px] shrink-0 text-subtle-foreground"><Clock at={at} /></span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{text}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** The figures under an answer. A job opens, and the last line leads to all of them. Where it is about jobs, the week is drawn over them with those jobs lit. */
function Rows({ rows, jobs, more, chat, last, arriving }: Found & { chat: ChatState; /** Whether a question it asks can still be answered. */ last: boolean; arriving: boolean }) {
  const { week, readWeek } = chat;
  const about = useMemo(() => new Set(jobs), [jobs]);
  const some = jobs.length > 0;
  useEffect(() => {
    if (some && !week) readWeek();
  }, [some, week, readWeek]);
  const drawn = some && week !== null && week.jobs.some(({ id }) => about.has(id));
  const from = arriving ? { opacity: 0, y: 8 } : false;
  const open = (job: string) => chat.go(chat.jobHref(job));
  /** A link the app follows itself, that still opens in a new tab when asked to. */
  const to = (href: string) => ({
    href,
    onClick: (event: React.MouseEvent) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      chat.go(href);
    },
  });
  return (
    <motion.div initial={arriving ? { opacity: 0, y: 12 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.44, ease: EASE_OUT_EXPO, delay: 0.16 }} className="rounded-card border border-hairline bg-card text-[13px]">
      {drawn ? <Skyline week={week} jobs={about} named onOpen={open} className="h-[124px] border-b border-hairline px-4 pb-2 pt-3 [&>div:first-child]:h-[calc(100%-26px)]" /> : null}
      <ul className="divide-y divide-hairline">
        {rows.map((row, index) => (
          <motion.li key={index} initial={from} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.36, ease: EASE_OUT_EXPO, delay: 0.24 + index * 0.05 }} className={cn(!drawn && "first:[&>*]:rounded-t-card", !more && "last:[&>*]:rounded-b-card")}>
            {row.lines ? (
              <Wrong row={row} lines={row.lines} />
            ) : row.job ? (
              <a {...to(chat.jobHref(row.job))} className={cn(ROW, PRESSED)}><Figure row={row} /></a>
            ) : row.says && last ? (
              <button type="button" onClick={() => chat.send(row.says as string)} className={cn(ROW, PRESSED, "w-full text-left")}><Figure row={row} /><ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground" /></button>
            ) : (
              <div className={ROW}><Figure row={row} /></div>
            )}
          </motion.li>
        ))}
      </ul>
      {more ? <a {...to(more.href)} className={cn(ROW, PRESSED, "justify-between rounded-b-card border-t border-hairline text-muted-foreground hover:text-foreground")}>{more.label}<ArrowRight aria-hidden className="size-4 shrink-0" /></a> : null}
    </motion.div>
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

/** A yes or a no written instead of pressed. Anything with more in it is a message of its own. */
const SAID_YES = /^\W*(?:yes|yeah|yep|yup|sure|ok|okay|go ahead|do it|please do|confirm)(?:[\s,]+(?:please|go ahead|do it|thanks))?\W*$/i;
const SAID_NO = /^\W*(?:no|nope|not now|never ?mind|don[’']?t|leave it)(?:[\s,]+(?:thanks|thank you))?\W*$/i;

/** What became of a change, once it isn't waiting. */
const ENDED: Record<Exclude<ChangeOffer["state"], "waiting" | "made">, (change: ChangeOffer) => string> = {
  declined: () => "Nothing was changed.",
  gone: () => "There was nothing left to change.",
  sent: ({ answer }) => (answer === "approved" ? "Approved, and done." : answer === "declined" ? "Your team said no to this." : answer === "expired" ? "Nobody answered in 7 days, so nothing was changed." : "Sent to the owners. Their answer will show here."),
};

/**
 * A change to the instance, which waits for a press. The words are the console's and what it is made to was found by
 * the host. Someone whose role doesn't allow it can send it to someone who may.
 */
function ChangeCard({ id, change, open, chat }: { id: string; change: ChangeOffer; /** Whether it can still be answered. */ open: boolean; chat: ChatState }) {
  const may = useOperatorCan()(PROPOSALS[change.change].needs);
  const pressed = chat.pressed?.message === id ? chat.pressed : null;
  const busy = pressed !== null && pressed.error === null;
  const { icon: Icon, ask, doing } = CHANGE[change.change];
  const waiting = change.state === "waiting" && open;
  const made = change.state === "made" || change.answer === "approved";
  const verb = change.change === "add_credit" ? `Add $${(change.amount ?? 0).toFixed(2)}` : change.change === "set_markup" ? `Set to ${change.amount}` : ask;
  const main: ChangeAnswer = may ? "make" : "send";
  const Mark = made ? Check : Icon;
  return (
    <motion.section {...RISE} layout aria-label={waiting ? "A change to make" : "A change"} className="rounded-card border border-hairline bg-card p-4">
      <div className={cn("flex gap-3", change.state === "made" && "items-center")}>
        <span aria-hidden className={cn("flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary transition-colors duration-300", made ? "text-foreground" : "text-muted-foreground")}>
          <motion.span key={made ? "made" : "asked"} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.36, ease: EASE_OUT_EXPO }}><Mark className="size-[18px]" strokeWidth={1.75} /></motion.span>
        </span>
        <div className="min-w-0 flex-1" aria-live="polite">
          <p className={cn("text-[15px] font-semibold leading-[22px] [overflow-wrap:anywhere]", waiting || made ? "text-foreground" : "text-muted-foreground")}>{made ? sentence(change.did) : `${sentence(change.asks)}${waiting ? "?" : ""}`}</p>
          {waiting ? <p className="mt-0.5 text-[13px] text-muted-foreground">{change.effect}</p> : change.state === "made" ? null : <p className="mt-0.5 text-[13px] text-muted-foreground">{change.state === "waiting" ? "Not answered, so nothing was changed." : ENDED[change.state](change)}</p>}
        </div>
      </div>
      {waiting ? (
        <>
          {may ? null : <p className="mt-2 pl-12 text-[13px] text-muted-foreground">Your role can’t make this change. An owner can.</p>}
          {pressed?.error ? <p role="alert" className="mt-3 text-[13px] text-destructive">{pressed.error}</p> : null}
          <div className="mt-4 flex flex-wrap justify-end gap-2 max-md:[&>button]:flex-1">
            <Button disabled={busy} onClick={() => chat.press(id, "decline")}>Not now</Button>
            <Button variant="primary" disabled={busy} onClick={() => chat.press(id, main)}>{busy && pressed.answer !== "decline" ? (may ? doing : "Sending…") : may ? verb : "Send to the owners"}</Button>
          </div>
        </>
      ) : null}
    </motion.section>
  );
}

/** A newer version: the button that installs it where this server can, and otherwise the way to where it is started. */
function UpdateCard({ update: { title, effect, href, command, version } }: { update: UpdateOffer }) {
  const can = useOperatorCan();
  const updating = useUpdating(null);
  const { copied, copy } = useCopied(command ?? "");
  return (
    <motion.section {...RISE} aria-label="An update" className="rounded-card border border-hairline bg-card p-4">
      <div className="flex gap-3">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground"><ArrowDownToLine className="size-[18px]" strokeWidth={1.75} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold leading-[22px] text-foreground">{title}</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">{effect}</p>
        </div>
      </div>
      {command ? <code className="mt-3 block rounded-[12px] bg-secondary px-3 py-2.5 font-mono text-[12px] leading-[18px] text-secondary-foreground [overflow-wrap:anywhere]">{command}</code> : null}
      {updating.progress || updating.error ? <div className="mt-4"><UpdateStanding updating={updating} /></div> : null}
      <UpdateQuestion updating={updating} />
      <div className={cn("mt-4 flex justify-end max-md:[&>*]:flex-1", updating.progress && "hidden")}>
        {version ? (
          can("install_update") ? <Button variant="primary" disabled={updating.busy} onClick={() => updating.start(version)}>Update</Button> : <p className="text-[13px] text-muted-foreground">An owner can install it.</p>
        ) : href ? (
          <Button variant="primary" asChild><a href={href} target="_blank" rel="noreferrer">Open GitHub<ArrowUpRight aria-hidden /></a></Button>
        ) : command ? (
          <Button variant="primary" onClick={copy}>{copied ? <><Check aria-hidden />Copied</> : <><Copy aria-hidden />Copy</>}</Button>
        ) : null}
      </div>
    </motion.section>
  );
}

function Answer({ message, last, chat, onChange }: { message: AgentMessage; last: boolean; chat: ChatState; onChange: () => void }) {
  const house = useHouseBrand();
  // Only an answer that was waited for comes in with any motion.
  const arriving = useRef(message.state === "working").current;
  const read = message.steps.filter((step) => step.kind === "tool" && step.app === null && step.state === "done");
  const running = message.steps.find((step) => step.state === "running");
  const made = message.generation_ids.flatMap((id) => chat.generations[id] ?? []);
  const kept = made.some((generation) => generation.state === "succeeded");
  // "It shows here when it's made" is over once it is.
  const settled = made.length > 0 && made.length === message.generation_ids.length && made.every(({ state }) => state !== "queued" && state !== "running");
  const offer = last ? message.offer : undefined;
  const file = kept && !chat.library ? made.map(chat.file).find((each) => each !== null) : null;
  return (
    <div className="flex flex-col gap-3">
      {message.state === "working" ? (
        <Thinking>{running && running.kind === "tool" ? running.title : "Thinking"}</Thinking>
      ) : read.length > 0 ? (
        <div className="flex items-start gap-2.5">{last && house ? <Creature mood={arriving ? "ready" : "rest"} className="mt-0.5 text-foreground/70" /> : null}<div>{read.map((step) => <Read key={step.id} title={step.title} detail={step.detail} />)}</div></div>
      ) : null}
      {message.change ? (
        <ChangeCard id={message.id} change={message.change} open={last} chat={chat} />
      ) : offer ? (
        <OfferCard offer={offer} onYes={() => chat.send(YES)} onChange={onChange} />
      ) : message.text && !settled ? (
        <Words text={message.text} arriving={arriving} />
      ) : null}
      {message.found && message.found.rows.length > 0 ? <Rows {...message.found} chat={chat} last={last} arriving={arriving} /> : null}
      {message.found?.update ? <UpdateCard update={message.found.update} /> : null}
      {made.map((generation) => <div key={generation.id} className="max-w-[520px]">{chat.tile(generation)}</div>)}
      {kept && chat.library ? (
        <div className="flex max-w-[520px] flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
          <p className="mr-auto">Saved to your Library</p>
          <Button size="sm" asChild>
            <a href={chat.library}><ExternalLink aria-hidden className="size-3.5" />Open in Studio</a>
          </Button>
        </div>
      ) : null}
      {/* With no Studio there is no Library to find it in again, so it is theirs to keep from here. */}
      {file ? (
        <div className="flex max-w-[520px] flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
          <p className="mr-auto">Kept in this chat</p>
          <Button size="sm" asChild>
            <a href={file.href} download={file.name}><Download aria-hidden className="size-3.5" />Download</a>
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function Said({ children }: { children: ReactNode }) {
  return (
    <motion.p {...RISE} className="ml-auto mt-3 max-w-[82%] whitespace-pre-wrap rounded-[16px] rounded-br-[4px] bg-secondary px-4 py-2.5 text-[15px] leading-[22px] text-secondary-foreground [overflow-wrap:anywhere]">
      {children}
    </motion.p>
  );
}

/** The chats before this one. */
function Earlier({ chat }: { chat: ChatState }) {
  const [open, setOpen] = useState(false);
  /** The chat that was asked to be deleted, until that is answered. */
  const [leaving, setLeaving] = useState<string | null>(null);
  const [list, setList] = useState<ConversationSummary[] | "failed" | null>(null);
  const { earlier } = chat;
  useEffect(() => {
    if (!open) return;
    setLeaving(null);
    let gone = false;
    earlier().then((found) => !gone && setList(found), () => !gone && setList("failed"));
    return () => {
      gone = true;
    };
  }, [open, earlier]);
  const remove = (id: string) =>
    void chat.remove(id).then(
      () => {
        setList((current) => (Array.isArray(current) ? current.filter((entry) => entry.id !== id) : current));
        if (id === chat.conversation?.id) chat.fresh();
      },
      () => setList("failed"),
    );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Earlier chats" title="Earlier chats" className={ROUND}><History aria-hidden /></button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[320px] max-w-[calc(100vw-32px)] p-1.5">
        {list === null ? (
          <p className="px-3 py-2.5 text-[13px] text-muted-foreground">Looking for earlier chats…</p>
        ) : list === "failed" ? (
          <p role="alert" className="px-3 py-2.5 text-[13px] text-destructive">Earlier chats couldn’t be read. Close this and open it again.</p>
        ) : list.length === 0 ? (
          <p className="px-3 py-2.5 text-[13px] text-muted-foreground">Your chats are kept here.</p>
        ) : (
          <ul aria-label="Earlier chats" className="max-h-[360px] overflow-y-auto">
            {list.map((entry) => entry.id === leaving ? (
              <li key={entry.id} role="group" aria-label={`Delete ${entry.title}?`} className="flex min-h-[52px] items-center gap-1.5 rounded-[14px] bg-hover py-1.5 pl-3 pr-1.5 text-[13px]">
                <span className="mr-auto">Delete this chat?</span>
                <Button size="sm" variant="ghost" onClick={() => setLeaving(null)}>Keep</Button>
                <Button size="sm" variant="destructive" autoFocus onClick={() => remove(entry.id)}>Delete</Button>
              </li>
            ) : (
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
                  onClick={() => setLeaving(entry.id)}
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

function Composer({ waiting, chat, say, words, setWords, field, hint }: { waiting: boolean; chat: ChatState; say: (words: string) => void; words: string; setWords: (words: string) => void; field: React.RefObject<HTMLTextAreaElement | null>; hint: string }) {
  const house = useHouseBrand();
  const ready = words.trim() !== "" && !chat.busy;
  const [sent, setSent] = useState(0);
  const submit = () => {
    if (!ready) return;
    say(words);
    setWords("");
    setSent((count) => count + 1);
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="relative flex items-end gap-1.5 rounded-card border border-hairline bg-card p-2 shadow-float transition-colors focus-within:border-input"
    >
      {waiting && house ? <BoxCreature letters={words.length} /> : null}
      <div className="min-w-0 flex-1">
        {/* As tall as what is written in it. A field under 16px would make a phone zoom in. */}
        <textarea
          ref={field}
          rows={1}
          value={words}
          maxLength={LONGEST}
          aria-label="Message"
          onChange={(event) => setWords(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            submit();
          }}
          placeholder={hint}
          className="block max-h-[140px] min-h-10 w-full resize-none bg-transparent px-3 py-2 text-[16px] leading-6 text-foreground outline-none [field-sizing:content] placeholder:text-subtle-foreground"
        />
      </div>
      <button type="submit" aria-label="Send" disabled={!ready} className="relative inline-flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-tool bg-primary text-primary-foreground outline-none transition-[background-color,color,transform] duration-200 enabled:active:scale-[0.92] focus-visible:ring-1 focus-visible:ring-ring disabled:bg-hover disabled:text-subtle-foreground">
        {/* The arrow leaves with what was written, and the next one comes up behind it. */}
        <AnimatePresence initial={false}>
          <motion.span key={sent} initial={{ y: 30 }} animate={{ y: 0 }} exit={{ y: -30 }} transition={{ duration: 0.42, ease: EASE_OUT_EXPO }} className="absolute"><ArrowUp aria-hidden className="size-[18px]" /></motion.span>
        </AnimatePresence>
      </button>
    </form>
  );
}

/** The chat, as a page or beside one. It is the same conversation in both. */
export function Chat({ beside = false }: { beside?: boolean }) {
  const chat = useChat();
  const can = useOperatorCan();
  const [words, setWords] = useState("");
  const [over, setOver] = useState<Idea | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const messages = chat?.conversation?.messages ?? [];
  const last = messages.at(-1);
  const made = chat ? Object.keys(chat.generations).length : 0;
  const empty = messages.length === 0 && (chat?.sending ?? null) === null && (chat?.opening ?? null) === null;
  const pageIdeas = chat?.ideas;
  const ideas = useMemo<ReadonlyArray<Idea>>(() => (beside && pageIdeas && pageIdeas.length > 0 ? pageIdeas.map((ask) => ({ ask, icon: Activity, lit: litBy(ask) })) : IDEAS), [beside, pageIdeas]);
  const moment = `${messages.length} ${last?.role === "agent" ? `${last.state} ${last.steps.length}` : ""} ${chat?.sending ?? ""} ${made}`;
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [moment]);
  useEffect(() => {
    // On a phone it would bring up the keyboard over what there is to ask.
    if (window.matchMedia("(hover: hover)").matches) field.current?.focus({ preventScroll: true });
  }, []);
  const readWeek = chat?.readWeek;
  useEffect(() => {
    if (empty) readWeek?.();
  }, [empty, readWeek]);
  if (!chat) return null;

  const { week } = chat;
  const Name = beside ? "h2" : "h1";
  const lit = over?.lit ?? null;
  const start = (ask: string) => {
    setOver(null);
    chat.send(ask);
  };
  /** A yes or a no to a change that waits is the same as pressing it. */
  const say = (text: string) => {
    const waits = last?.role === "agent" && last.change?.state === "waiting" ? last.change : null;
    if (last && waits && SAID_YES.test(text)) chat.press(last.id, can(PROPOSALS[waits.change].needs) ? "make" : "send");
    else if (last && waits && SAID_NO.test(text)) chat.press(last.id, "decline");
    else chat.send(text);
  };
  const about = (idea: Idea) => ({ onClick: () => start(idea.ask), onPointerEnter: (event: React.PointerEvent) => event.pointerType === "mouse" && setOver(idea), onPointerLeave: () => setOver(null), onFocus: () => setOver(idea), onBlur: () => setOver(null) });
  const pays = <p className="text-[12px] text-subtle-foreground">Answers are paid from Funding.</p>;
  const house = useHouseBrand();
  const list = (
    <ul className={house ? "mb-8" : "mb-3"}>
      {ideas.map((idea) => (
        <li key={idea.ask}>
          <button type="button" {...about(idea)} className={cn("flex min-h-11 w-full items-center gap-3.5 rounded-[14px] px-2 text-left text-muted-foreground outline-none transition-colors hover:bg-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring", beside ? "text-[14px]" : "text-[15px]")}>
            <idea.icon aria-hidden className="size-[18px] shrink-0 text-subtle-foreground" strokeWidth={1.75} />
            {idea.ask}
          </button>
        </li>
      ))}
    </ul>
  );
  const chips = (
    <ul className="mt-5 flex flex-wrap justify-center gap-2">
      {ideas.map((idea, index) => (
        <motion.li key={idea.ask} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE_OUT_EXPO, delay: 0.1 + index * 0.05 }}>
          <button type="button" {...about(idea)} className="flex h-10 items-center gap-2 rounded-full border border-hairline bg-card px-4 text-[14px] text-muted-foreground outline-none transition-[background-color,color,transform] duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.97]">
            <idea.icon aria-hidden className="size-4 shrink-0" strokeWidth={1.75} />
            {idea.ask}
          </button>
        </motion.li>
      ))}
    </ul>
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-full min-h-0 flex-col">
        <header className={cn("flex h-[60px] shrink-0 items-center justify-end gap-1 md:h-(--page-bar)", beside ? "pl-5 pr-3 md:border-b md:border-hairline" : "px-4 md:px-6")}>
          <Name className={cn("mr-auto min-w-0 truncate text-[15px] font-semibold leading-6 tracking-[-0.01em]", empty && !beside && "sr-only")}>{chat.conversation?.title ?? "Chat"}</Name>
          <Earlier chat={chat} />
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
        <div className={cn("flex min-h-0 flex-1 flex-col", empty && "overflow-y-auto overflow-x-hidden")}>
          {empty ? (
            <div className={cn("flex flex-1 flex-col justify-end", beside ? "px-3" : "px-4 md:px-6")}>
              {/* On a phone and beside a page the week is over the words, and the field is at the foot from the start. */}
              <Skyline week={week} lit={lit} className={cn("max-h-[190px] min-h-[72px] flex-1", beside ? "mx-2" : "md:hidden")} />
              <SkylineKey week={week} lit={lit} className={cn("mb-5 mt-3 min-h-9 px-2 [&>div>span:first-child]:w-full", !beside && "md:hidden")} />
              <div className={cn("mx-auto w-full max-w-[720px]", !beside && "md:text-center")}>
                <motion.p initial={{ opacity: 0, y: 10, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.5, ease: EASE_OUT_EXPO }} className={cn(house ? "font-pixel font-medium tracking-[-0.045em]" : "font-semibold tracking-[-0.022em]", beside ? "px-2 text-[26px] leading-[30px]" : "text-[44px] leading-[48px] max-md:px-2 max-md:text-[34px] max-md:leading-9")}>What do you need?</motion.p>
                <p className={cn("min-h-6 text-muted-foreground transition-opacity duration-500", week ? "opacity-100" : "opacity-0", beside ? "mb-2 px-2 text-[13px] leading-6" : "mt-1 text-[15px] leading-6 max-md:mb-2 max-md:px-2 md:mb-7")}>{week ? todayWords(week) : null}</p>
                <div className={cn(!beside && "md:hidden")}>{list}</div>
              </div>
            </div>
          ) : (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3, delay: 0.06 }} ref={log} className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain", beside ? "px-4" : "px-4 md:px-6")}>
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
                    <Thinking>Thinking</Thinking>
                  </>
                ) : null}
                {chat.opening === "reading" ? <Thinking>Opening the chat</Thinking> : null}
                {chat.opening === "missing" ? <p className="text-[15px] leading-6 text-muted-foreground">This chat isn’t here. It may have been deleted. Ask something to start a new one.</p> : null}
              </div>
            </motion.div>
          )}
          {/* The same field all along: from the middle of the page to its foot when the first message goes. */}
          <motion.div layout="position" transition={{ layout: LAYOUT_SPRING }} className={cn("relative z-10 shrink-0", beside ? "px-3 pb-3" : "px-4 md:px-6", !beside && (empty ? "pb-0" : "pb-4 md:pb-5"))}>
            <div className="mx-auto w-full max-w-[720px]">
              {chat.error ? <p role="alert" className="mb-2 px-3 text-[13px] text-destructive">{chat.error}</p> : null}
              <Composer waiting={empty} chat={chat} say={say} words={words} setWords={setWords} field={field} hint={empty ? HINT : "Ask a follow-up"} />
              {empty && beside ? <div className="px-3 pt-3">{pays}</div> : null}
            </div>
          </motion.div>
          {empty && !beside ? (
            <div className="flex flex-col px-4 pb-4 pt-3 text-center md:flex-[1.5] md:px-6 md:pb-5 md:pt-0">
              <div className="mx-auto hidden w-full max-w-[760px] md:block">{chips}</div>
              <div className="md:mt-5">{pays}</div>
              <Skyline week={week} lit={lit} named onOpen={(job) => chat.go(chat.jobHref(job))} className="mt-auto hidden h-[clamp(120px,27vh,280px)] pt-8 md:block [&>div:first-child]:h-[calc(100%-26px)]" />
              <SkylineKey week={week} lit={lit} className="mt-3 hidden md:block [&>div]:justify-center" />
            </div>
          ) : null}
        </div>
      </div>
    </MotionConfig>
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
