"use client";

import { stillFrom } from "@livepeer/api-client/generation-inputs";
import type { Generation, Quote } from "@livepeer/api-client/types";
import { Button, StatusPill, SurfacePart, Travels, cn } from "@livepeer/ui";
import { Download, Flag, Plus, Wand2, RotateCcw, SlidersHorizontal } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

import { Film, Waiting, type Footage } from "../media/film";
import { MediaStill } from "../media/media-still";
import { ResultReportSheet, resultReportTitle, type ResultReporting } from "../reporting/result-report";
import { Arrival } from "./arrival";
import { carryToLibrary } from "./carry";
import { BeforeAfter } from "./before-after";
import { ChangeBox } from "./change-box";
import { beforeOf, takesOf } from "./changes";
import { downloadName } from "./download-name";
import { FRAME, Frame } from "./frame";
import type { MediumSpec, Shape } from "./mediums";
import { isOpen, useShots } from "./shots";
import { Takes } from "./takes";
import { Waveform } from "./waveform";
import { Words } from "./words";

export interface ShotStageProps {
  spec: MediumSpec;
  /** What was asked for together: one, or as many images as were asked for at once. */
  shots: ReadonlyArray<Generation>;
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

/** Leaves the page as the picture comes, in the frame they were waiting in. */
function Leaves({ children }: { children: React.ReactNode }) {
  return <motion.div initial={false} exit={{ opacity: 0, filter: "blur(14px)", transition: { duration: 0.6 } }} className="absolute inset-0">{children}</motion.div>;
}

/** One shot in its frame, from the words that asked for it to what they made. */
function One({ shot, before, held, settled, hidden }: { shot: Generation; /** What it was changed from. */ before: Footage | null; /** The new one alone, while more is asked of it. */ held: boolean; settled: boolean; /** Laid out and playing, but not to be seen: it is somewhere else for now. */ hidden: boolean }) {
  const { request, state, inputs, artwork } = shot;
  const audio = request.kind === "audio";
  const start = before ?? (stillFrom(inputs) ? { image: stillFrom(inputs), video: null, artwork } : null);
  return (
    <>
      <AnimatePresence initial={false}>
        {state === "succeeded" ? null : (
          <Leaves key="waiting">
            {start ? <MediaStill image={start.image} video={start.video} artwork={start.artwork} still eager className={cn("transition-[filter] duration-500", state === "failed" ? "[filter:saturate(0.15)]" : "[filter:saturate(0.6)]")} /> : <Words lit={state !== "failed"}>{request.prompt}</Words>}
            {start && state !== "failed" ? <Waiting /> : null}
          </Leaves>
        )}
      </AnimatePresence>
      {state !== "succeeded" ? null : audio ? (
        <motion.div initial={settled ? false : { opacity: 0, scaleY: 0.2, filter: "blur(8px)" }} animate={{ opacity: 1, scaleY: 1, filter: "blur(0px)" }} transition={{ duration: 0.9, ease: [0.19, 1, 0.22, 1] }} className="absolute inset-0 text-foreground"><Waveform seed={artwork.seed} /></motion.div>
      ) : before && !held ? (
        <BeforeAfter before={before} after={shot} says={request.prompt} settled={settled} />
      ) : (
        <div className={cn("absolute inset-0", hidden && "opacity-0")}><Film footage={shot} says={request.prompt} settled={settled || hidden || before !== null} /></div>
      )}
    </>
  );
}

/** Several at once, each coming into focus as it is made. A finished one can be looked at by itself. */
function Several({ shots, settled, onChoose, onRetry }: Pick<ShotStageProps, "shots" | "onChoose" | "onRetry"> & { settled: boolean }) {
  const shape = shots[0]?.request.aspect ?? "1:1";
  return (
    <>
      <div className="grid grid-cols-2 gap-1.5 bg-card">
        {shots.map((shot, index) => (
          <div key={shot.id} className={cn("relative overflow-hidden rounded-xl bg-muted", CELL[shape])}>
            {shot.state === "succeeded" ? (
              <button type="button" onClick={() => onChoose(shot)} aria-label={`Look at image ${index + 1} by itself`} className="absolute inset-0 transition-transform duration-300 ease-out-expo active:scale-[0.985]">
                <Film footage={shot} says="" settled={settled} />
              </button>
            ) : shot.state === "failed" ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-3 text-center text-caption text-muted-foreground">
                <p>{shot.failure?.message ?? "This one didn’t finish."}</p>
                {canRetry(shot) ? <Button size="sm" onClick={() => onRetry(shot)}><RotateCcw />Try again</Button> : null}
              </div>
            ) : <Waiting />}
          </div>
        ))}
      </div>
      <AnimatePresence initial={false}>{shots.every(isOpen) ? <Leaves key="words"><Words>{shots[0]?.request.prompt ?? ""}</Words></Leaves> : null}</AnimatePresence>
    </>
  );
}

/** What was asked for and what comes of it, on the surface it was asked for on. */
export function ShotStage({ spec, shots, onCancel, onRetry, onReuse, onAnother, onChoose, change, reporting }: ShotStageProps) {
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

  // One already seen, opened again, is simply there. The first of a visit gets the whole room.
  const place = useRef<HTMLSpanElement>(null);
  const [settled] = useState(() => making.length === 0 && shots.every(({ id }) => hasSeen(id)));
  const [room, setRoom] = useState<"none" | "down" | "landed">("none");
  const onlyMade = only?.state === "succeeded" ? only.id : null;
  const handled = useRef(false);
  useLayoutEffect(() => {
    for (const { id } of made) see(id);
    if (settled || !onlyMade || handled.current) return;
    handled.current = true;
    // A changed one is looked at beside what it was, in its place.
    if (kind !== "audio" && !calm && !before && takeTheRoom()) setRoom("down");
  }, [made, see, settled, onlyMade, kind, calm, before, takeTheRoom]);
  const from = useCallback(() => place.current?.getBoundingClientRect() ?? null, []);
  const inPlace = () => place.current?.parentElement?.querySelector<HTMLElement>("[data-made]") ?? null;

  const file = only && done ? (only.image ?? only.video) : null;
  const status = failed ? "Didn’t finish" : making.length > 0 ? (making.every(({ state }) => state === "queued") ? "Waiting its turn" : made.length > 0 ? `${made.length} of ${shots.length} made` : "Making it") : made.some(({ media_id }) => media_id) ? "In your library" : "Finished";

  return (
    <>
      <h2 tabIndex={-1} className="sr-only">{done ? "What was made" : "Being made"}</h2>
      <Frame className={cn("mx-auto", kind === "audio" ? "h-40" : only ? FRAME[aspect] : cn(SEVERAL[aspect], "border-0 bg-transparent"))}>
        <span ref={place} aria-hidden className="absolute inset-0" />
        {only ? <One shot={only} before={before} held={changing} settled={settled} hidden={room === "down"} /> : <Several shots={shots} settled={settled} onChoose={onChoose} onRetry={onRetry} />}
      </Frame>
      {changing && only && change ? <ChangeBox quote={() => change.quote(only)} onMake={(words) => change.make(only, words)} onBack={leaveIt} /> : <>
      {takes.some(({ id }) => id !== only?.id) ? <Takes takes={takes} current={only?.id ?? ""} onChoose={onChoose} /> : null}
      {done || failed || before || stillFrom(subject.inputs) ? (
        <SurfacePart className="mt-3.5 px-0.5"><p className="line-clamp-3 text-[15px] font-medium leading-[22px] tracking-[-0.008em] [overflow-wrap:anywhere]">{failed ? (failed.failure?.message ?? "It wasn’t made. Try it again.") : prompt}</p></SurfacePart>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-2.5 px-0.5 lg:flex-nowrap">
        <Travels name="status"><StatusPill tone={failed ? "stopped" : done ? "done" : "waiting"}>{status}</StatusPill></Travels>
        {making.length > 0 ? <SurfacePart className="min-w-0"><p className="text-pretty text-[13px] leading-[18px] text-muted-foreground">{before ? "The one you have stays as it is." : progressWords(making)}</p></SurfacePart> : null}
        {only && done && (file || canChange || (reporting && only.media_id)) ? (
          <SurfacePart className="flex gap-0.5">
            {file ? <Button asChild size="icon-sm" variant="ghost"><a href={file} download={downloadName({ words: prompt, video: only.video !== null })} aria-label="Download" title="Download"><Download /></a></Button> : null}
            {canChange ? <Button size="icon-sm" variant="ghost" aria-label="Reuse settings" title="Reuse settings" onClick={() => onReuse(subject)}><SlidersHorizontal /></Button> : null}
            {reporting && only.media_id ? <Button size="icon-sm" variant="ghost" aria-label={resultReportTitle(kind)} title={resultReportTitle(kind)} onClick={() => setReportOpen(true)}><Flag /></Button> : null}
          </SurfacePart>
        ) : null}
        <SurfacePart className="flex w-full gap-1.5 lg:ml-auto lg:w-auto">
          {making.length > 0 && making.every(({ state }) => state === "queued") ? <Button className="flex-1 lg:flex-none" onClick={() => onCancel(making)}>Cancel</Button> : null}
          {(done && !canChange) || (failed && !canRetry(failed)) ? <Button className="flex-1 lg:flex-none" onClick={() => onReuse(subject)}><SlidersHorizontal />Reuse settings</Button> : null}
          {failed && canRetry(failed) ? <Button variant="primary" className="order-last flex-1 lg:flex-none" onClick={() => onRetry(failed)}><RotateCcw />Try again</Button> : null}
          <Button variant={making.length > 0 ? "ghost" : canChange || (failed && canRetry(failed)) ? "secondary" : "primary"} className="flex-1 lg:flex-none" onClick={onAnother}><Plus />{spec.another}</Button>
          {canChange ? <Button ref={changeButton} variant="primary" className="flex-1 lg:flex-none" onClick={() => setChanging(true)}><Wand2 />Change it</Button> : null}
        </SurfacePart>
      </div>
      </>}
      {reporting && only?.media_id ? <ResultReportSheet open={reportOpen} onOpenChange={setReportOpen} mediaId={only.media_id} kind={kind} reporting={reporting} /> : null}
      {only && room !== "none" ? (
        <Arrival
          generation={only}
          from={from}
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
