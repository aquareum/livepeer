"use client";

import { stillFrom } from "@livepeer/api-client/generation-inputs";
import type { Generation, Quote } from "@livepeer/api-client/types";
import { Button, cn } from "@livepeer/ui";
import { Check, Download, Flag, Plus, Wand2, RotateCcw, SlidersHorizontal } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { ShotDots } from "../chat/shot-dots";
import { FrameDots } from "../home/frame-dots";
import { Film, Glow, type Footage } from "../media/film";
import { MediaStill } from "../media/media-still";
import { ResultReportSheet, resultReportTitle, type ResultReporting } from "../reporting/result-report";
import { Arrival } from "./arrival";
import { BeforeAfter } from "./before-after";
import { carryToLibrary } from "./carry";
import { ChangeBox } from "./change-box";
import { beforeOf, takesOf } from "./changes";
import { downloadName } from "./download-name";
import { BOX, FRAME, Frame, SET } from "./frame";
import type { MediumSpec, Shape } from "./mediums";
import { isOpen, useShots } from "./shots";
import { Takes } from "./takes";
import { Waveform } from "./waveform";

export interface ShotStageProps {
  spec: MediumSpec;
  /** What was asked for together: one, or as many images as were asked for at once. */
  shots: ReadonlyArray<Generation>;
  /** What its light falls on the page from: one that is finished. */
  lit?: Generation | undefined;
  onCancel: (shots: ReadonlyArray<Generation>) => void;
  onRetry: (shot: Generation) => void;
  /** Goes back to asking, with these words and settings or with none. */
  onReuse: (shot: Generation) => void;
  onAnother: () => void;
  /** Looks at one of several by itself. */
  onChoose: (shot: Generation) => void;
  /** How a finished one is changed: what it costs, and asking for it. Absent when nothing here can. */
  change?: { quote: (shot: Generation) => Promise<Quote | { refused: string } | null>; make: (shot: Generation, words: string) => Promise<void> } | undefined;
  reporting?: ResultReporting | undefined;
}

const nothing = () => undefined;

/** Several of a shape, two across. */
const SEVERAL: Record<Shape, string> = { "16:9": "w-full", "9:16": "w-[min(100%,400px)]", "1:1": "w-[min(100%,520px)]" };
const CELL: Record<Shape, string> = { "16:9": "aspect-video", "9:16": "aspect-[9/16]", "1:1": "aspect-square" };

const canRetry = (shot: Generation): boolean => shot.failure?.code !== "insufficient_credits" && shot.failure?.code !== "account_paused";

/** What is said beside the status while something is being made. Nothing is made up: how far along it is is said only when it is known. */
function progressWords(shots: ReadonlyArray<Generation>): string {
  if (shots.every(({ state }) => state === "queued")) return "Cancelling now costs nothing.";
  const [first] = shots.filter(({ state }) => state === "running");
  const far = first?.progress === null || first?.progress === undefined ? null : `${Math.round(first.progress * 100)}% done.`;
  const long = first?.typical_seconds ? `About ${first.typical_seconds} seconds.` : null;
  return [far ?? long, "You can leave. It’ll be in your library."].filter(Boolean).join(" ");
}

/** Goes from the page as the picture comes, in the frame they were waiting in. */
function Leaves({ children }: { children: ReactNode }) {
  return <motion.div initial={false} exit={{ opacity: 0, transition: { duration: 0.6 } }} className="absolute inset-0">{children}</motion.div>;
}

/** Where a finished one starts again from: just past the black that some videos open on. */
const OPENING_S = 0.1;

/** One shot in its frame: the frame's own dots, moving while it is made, and then the picture that comes out of them. */
function One({ shot, before, held, settled, hidden, onShown }: {
  shot: Generation;
  /** What it was changed from. */
  before: Footage | null;
  /** The new one alone, while more is asked of it. */
  held: boolean;
  settled: boolean;
  /** Laid out and playing, but not to be seen: it is somewhere else for now. */
  hidden: boolean;
  /** It has come out of the dots, and is all there. */
  onShown: () => void;
}) {
  const { request, state, inputs, artwork } = shot;
  const audio = request.kind === "audio";
  const done = state === "succeeded";
  const image = stillFrom(inputs);
  const start = before ?? (image ? { image, video: null, artwork } : null);
  const [shown, setShown] = useState<"dots" | "under" | "whole">(settled ? "whole" : "dots");
  const player = useRef<HTMLDivElement>(null);
  // A change is uncovered from one side to the other instead, over what it was.
  const develops = !settled && shown !== "whole" && state !== "failed" && !(done && before);
  return (
    <>
      <AnimatePresence initial={false}>
        {done || !start ? null : <Leaves key="start"><MediaStill image={start.image} video={start.video} artwork={start.artwork} still eager className={cn("opacity-60 transition-[filter] duration-500", state === "failed" ? "[filter:saturate(0.15)]" : "[filter:saturate(0.6)]")} /></Leaves>}
      </AnimatePresence>
      {state === "failed" && !start ? <FrameDots strength={0.4} /> : null}
      {!done ? null : audio ? (
        <motion.div initial={settled ? false : { opacity: 0, scaleY: 0.2 }} animate={{ opacity: 1, scaleY: 1 }} transition={{ duration: 0.9, ease: [0.19, 1, 0.22, 1] }} className="absolute inset-0 text-foreground"><Waveform seed={artwork.seed} /></motion.div>
      ) : before && !held ? (
        <BeforeAfter before={before} after={shot} says={request.prompt} settled={settled} />
      ) : (
        <>
          {/* Its first frame, which the dots are drawn from. The player takes a moment to load, so this lies over it and then gives way. */}
          {develops || shown === "under" ? <div aria-hidden className={cn("pointer-events-none absolute -inset-px z-[1]", shown === "dots" && "opacity-[0.01]")}><MediaStill image={shot.image} video={shot.video} artwork={artwork} still eager /></div> : null}
          <div ref={player} className={cn("absolute inset-0", ((develops && shown === "dots") || hidden) && "opacity-0")}><Film footage={shot} says={request.prompt} settled /></div>
        </>
      )}
      {develops ? <ShotDots state={done ? "arrived" : state === "queued" ? "waiting" : "making"} travels={false} onRevealed={() => setShown("under")} onDone={() => {
        // The player has been running under its first frame. It starts there again, so nothing jumps.
        const film = player.current?.querySelector("video");
        if (film) film.currentTime = OPENING_S;
        setShown("whole");
        onShown();
      }} /> : null}
    </>
  );
}

/** Several at once, each coming into focus as it is made. A finished one can be looked at by itself. */
function Several({ shots, settled, onChoose, onRetry }: Pick<ShotStageProps, "shots" | "onChoose" | "onRetry"> & { settled: boolean }) {
  const shape = shots[0]?.request.aspect ?? "1:1";
  return (
    <div className="grid grid-cols-2 gap-2">
      {shots.map((shot, index) => (
        <div key={shot.id} className={cn("relative overflow-hidden rounded-tool border border-hairline bg-background", CELL[shape])}>
          {shot.state === "succeeded" ? (
            <button type="button" onClick={() => onChoose(shot)} aria-label={`Look at image ${index + 1} by itself`} className="absolute inset-0 transition-transform duration-300 ease-out-expo active:scale-[0.985]">
              <Film footage={shot} says="" settled={settled} />
            </button>
          ) : shot.state === "failed" ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-3 text-center text-caption text-muted-foreground">
              <p>{shot.failure?.message ?? "This one didn’t finish."}</p>
              {canRetry(shot) ? <Button size="sm" onClick={() => onRetry(shot)}><RotateCcw />Try again</Button> : null}
            </div>
          ) : <ShotDots state={shot.state === "queued" ? "waiting" : "making"} travels={false} onRevealed={nothing} onDone={nothing} />}
        </div>
      ))}
    </div>
  );
}

/** What was asked for and what comes of it, on the surface it was asked for on. */
export function ShotStage({ spec, shots, lit, onCancel, onRetry, onReuse, onAnother, onChoose, change, reporting }: ShotStageProps) {
  const { shots: all, hasSeen, see, takeTheRoom } = useShots();
  const calm = useReducedMotion() ?? false;
  const [reportOpen, setReportOpen] = useState(false);
  const only = shots.length === 1 ? shots[0] : undefined;
  const subject = shots[0] as Generation;
  const { kind, prompt, aspect } = subject.request;
  const made = shots.filter(({ state }) => state === "succeeded");
  const making = shots.filter(isOpen);
  const failed = only?.state === "failed" ? only : null;
  const done = making.length === 0 && made.length > 0;
  const before = only ? beforeOf(only, all) : null;
  const takes = only && only.request.kind !== "audio" ? takesOf(only, all) : [];
  const [changing, setChanging] = useState(false);
  const canChange = Boolean(change && done && only?.media_id && kind !== "audio");
  const changeButton = useRef<HTMLButtonElement>(null);
  const leaveIt = () => {
    setChanging(false);
    requestAnimationFrame(() => changeButton.current?.focus({ preventScroll: true }));
  };

  // One already seen, opened again, is simply there. The first of a visit gets the whole room, once it has come out of the dots.
  const place = useRef<HTMLSpanElement>(null);
  const [settled] = useState(() => making.length === 0 && shots.every(({ id }) => hasSeen(id)));
  const [room, setRoom] = useState<"none" | "taken" | "down" | "landed">("none");
  useLayoutEffect(() => {
    for (const { id } of made) see(id);
  }, [made, see]);
  const from = useCallback(() => place.current?.getBoundingClientRect() ?? null, []);
  const inPlace = () => place.current?.parentElement?.querySelector<HTMLElement>("[data-made]") ?? null;

  const file = only && done ? (only.image ?? only.video) : null;
  const status = failed ? "Didn’t finish" : making.length > 0 ? (making.every(({ state }) => state === "queued") ? "Waiting its turn" : made.length > 0 ? `${made.length} of ${shots.length} made` : "Making it") : made.some(({ media_id }) => media_id) ? "In your library" : "Finished";

  return (
    <>
      <h2 tabIndex={-1} className="sr-only">{done ? "What was made" : "Being made"}</h2>
      <div className={cn(SET, kind === "audio" && "md:h-[168px]", !only && "md:h-auto")}>
        <AnimatePresence>{lit ? <Glow key={lit.id} footage={lit} first={false} /> : null}</AnimatePresence>
        <Frame className={cn(kind === "audio" ? "h-[132px] w-full md:h-full" : only ? FRAME[aspect] : cn(SEVERAL[aspect], "border-0 bg-transparent"))}>
          <span ref={place} aria-hidden className="absolute inset-0" />
          {only ? <One key={only.id} shot={only} before={before} held={changing} settled={settled} hidden={room === "down"} onShown={() => kind !== "audio" && !calm && !changing && takeTheRoom() && setRoom("taken")} /> : <Several shots={shots} settled={settled} onChoose={onChoose} onRetry={onRetry} />}
        </Frame>
      </div>
      {changing && only && change ? (
        <motion.div initial="before" animate="here" variants={{ here: { transition: { staggerChildren: 0.035 } } }}>
          <ChangeBox quote={() => change.quote(only)} onMake={(words) => change.make(only, words)} onBack={leaveIt} />
        </motion.div>
      ) : <>
      {takes.some(({ id }) => id !== only?.id) ? <Takes takes={takes} current={only?.id ?? ""} onChoose={onChoose} /> : null}
      <div data-composer className={cn(BOX, "mt-3")}>
        <p className="line-clamp-3 min-h-[60px] px-2.5 pt-2 text-[17px] leading-[1.5] text-foreground [overflow-wrap:anywhere]">{failed ? (failed.failure?.message ?? "It wasn’t made. Try it again.") : prompt}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-y-2">
          <p role="status" className={cn("flex min-h-9 min-w-0 flex-1 items-center gap-2 px-2.5 text-body text-muted-foreground", !done && "max-md:basis-full max-md:flex-col max-md:items-start max-md:gap-0.5")}>
            {done ? <span aria-hidden className="flex size-4 shrink-0 items-center justify-center rounded-full bg-brand-fill text-card"><Check className="size-2.5" strokeWidth={3.5} /></span> : null}
            <span className={cn("shrink-0", !done && "text-foreground")}>{status}</span>
            {making.length > 0 ? <span className="min-w-0 text-pretty">{before ? "The one you have stays as it is." : progressWords(making)}</span> : null}
          </p>
          {only && done && (file || canChange || (reporting && only.media_id)) ? (
            <div className="flex gap-0.5 md:mr-1.5">
              {file ? <Button asChild size="icon" className="md:size-9" variant="ghost"><a href={file} download={downloadName({ words: prompt, video: only.video !== null })} aria-label="Download" title="Download"><Download /></a></Button> : null}
              {canChange ? <Button size="icon" className="md:size-9" variant="ghost" aria-label="Reuse settings" title="Reuse settings" onClick={() => onReuse(subject)}><SlidersHorizontal /></Button> : null}
              {reporting && only.media_id ? <Button size="icon" className="md:size-9" variant="ghost" aria-label={resultReportTitle(kind)} title={resultReportTitle(kind)} onClick={() => setReportOpen(true)}><Flag /></Button> : null}
            </div>
          ) : null}
          <div className={cn("flex gap-1.5 [&>button]:md:h-9", done && "max-md:w-full [&>button]:max-md:h-11 [&>button]:max-md:flex-1")}>
            {making.length > 0 && making.every(({ state }) => state === "queued") ? <Button variant="ghost" onClick={() => onCancel(making)}>Cancel</Button> : null}
            {(done && !canChange) || (failed && !canRetry(failed)) ? <Button onClick={() => onReuse(subject)}><SlidersHorizontal />Reuse settings</Button> : null}
            {failed && canRetry(failed) ? <Button variant="primary" className="order-last" onClick={() => onRetry(failed)}><RotateCcw />Try again</Button> : null}
            <Button variant={making.length > 0 ? "ghost" : canChange || (failed && canRetry(failed)) ? "secondary" : "primary"} onClick={onAnother}><Plus />{spec.another}</Button>
            {canChange ? <Button ref={changeButton} variant="primary" onClick={() => setChanging(true)}><Wand2 />Change it</Button> : null}
          </div>
        </div>
      </div>
      </>}
      {reporting && only?.media_id ? <ResultReportSheet open={reportOpen} onOpenChange={setReportOpen} mediaId={only.media_id} kind={kind} reporting={reporting} /> : null}
      {only && room !== "none" ? (
        <Arrival
          generation={only}
          from={from}
          onLifted={() => setRoom((now) => (now === "taken" ? "down" : now))}
          onLeaving={(at) => {
            const film = inPlace()?.querySelector("video");
            if (film) film.currentTime = at;
          }}
          onLanded={() => setRoom("landed")}
          onGone={() => {
            setRoom("none");
            const picture = inPlace();
            if (picture) setTimeout(() => picture.isConnected && carryToLibrary(picture), 450);
          }}
        />
      ) : null}
    </>
  );
}
