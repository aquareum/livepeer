"use client";

import { cn } from "@livepeer/ui";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";

import { fit, isLit, litWords, type Lit, type Square, type Week, type WeekJob } from "./week";

const CLOCK = new Intl.DateTimeFormat("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("en-US", { weekday: "short" });
/** How long a square takes to fall, and how much later the last column starts than the first. */
const FALL_MS = 620;
const SPREAD_MS = 620;
const REST = 0.78;
const DIMMED = 0.2;

/** How wide a square is, with the gap beside it left out. */
const sizeOf = (pitch: number) => pitch - Math.max(2, Math.round(pitch * 0.2));

/** Whether the squares have fallen once since the page was loaded. After that they are simply there. */
let fallen = false;

interface Look {
  alpha: number;
}

export interface SkylineProps {
  week: Week | null;
  /** What to light. Everything rests when null. */
  lit?: Lit;
  /** Light these jobs, whatever `lit` says. */
  jobs?: ReadonlySet<string> | null;
  /** Names the days along the ground, and says what a square is under the pointer. */
  named?: boolean;
  /** What pressing a square opens, given its job. Only where squares are named. */
  onOpen?: (job: string) => void;
  className?: string;
}

/**
 * The last seven days, a square a job, stacked where its time falls and coloured by what it made. Squares light and dim
 * as a question is about them. It only shows what the words beside it say, so a screen reader is told nothing of it.
 */
export function Skyline({ week, lit = null, jobs = null, named = false, onOpen, className }: SkylineProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const [under, setUnder] = useState<{ square: Square; x: number; y: number } | null>(null);
  const looks = useRef(new Map<string, Look>());
  const theme = useThemeName();

  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const watch = new ResizeObserver(() => setBox(node.clientWidth > 0 ? { width: node.clientWidth, height: node.clientHeight } : null));
    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  const laid = useMemo(() => (box ? fit(week ?? { days: [0, 1], jobs: [] }, box.width, box.height - 2) : null), [week, box]);

  useEffect(() => {
    const node = canvas.current;
    const pen = node?.getContext("2d");
    if (!node || !pen || !box || !laid) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    node.width = Math.round(box.width * ratio);
    node.height = Math.round(box.height * ratio);
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    const colour = colours(node);
    const { pitch, columns, squares } = laid;
    const size = sizeOf(pitch);
    const radius = Math.max(1, size * 0.18);
    const left = (box.width - columns * pitch + (pitch - size)) / 2;
    const falls = !fallen && !still && squares.length > 0;
    if (falls) fallen = true;
    const began = performance.now();
    const lives = squares.some(({ job }) => job.state === "running");
    let frame = 0;
    let before = began;

    const draw = (now: number) => {
      const step = still ? 1 : 1 - Math.exp(-(now - before) / 90);
      before = now;
      let moving = false;
      pen.clearRect(0, 0, box.width, box.height);
      const top = (row: number) => box.height - (row + 1) * pitch + (pitch - size);
      const put = (x: number, y: number) => {
        pen.beginPath();
        pen.roundRect(x, y, size, size, radius);
        pen.fill();
      };
      // The ground, so a quiet week is still a week. A line and not a square, which would read as a job.
      pen.fillStyle = colour.ground;
      pen.globalAlpha = 1;
      const taken = new Set(squares.filter(({ row }) => row === 0).map(({ column }) => column));
      for (let column = 0; column < columns; column += 1) if (!taken.has(column)) pen.fillRect(left + column * pitch, box.height - 2, size, 2);

      for (const { job, column, row } of squares) {
        const chosen = jobs ? jobs.has(job.id) : isLit(job, lit, week?.top ?? null);
        const aim = jobs || lit ? (chosen ? 1 : DIMMED) : REST;
        const look = looks.current.get(job.id) ?? { alpha: aim };
        look.alpha += (aim - look.alpha) * step;
        if (Math.abs(aim - look.alpha) > 0.004) moving = true;
        else look.alpha = aim;
        looks.current.set(job.id, look);
        let alpha = look.alpha;
        let y = top(row);
        if (falls) {
          const part = Math.min(1, Math.max(0, (now - began - (column / columns) * SPREAD_MS - row * 22) / FALL_MS));
          if (part < 1) moving = true;
          const eased = part === 1 ? 1 : 1 - 2 ** (-10 * part);
          y -= (1 - eased) * box.height * 0.7;
          alpha *= Math.min(1, part * 3);
        }
        if (job.state === "running" && !still) alpha *= 0.62 + 0.38 * Math.sin((now - began) / 420);
        pen.globalAlpha = Math.max(0, alpha);
        // Red only says that it failed, and only while failures are what is being looked at.
        pen.fillStyle = job.state === "failed" && chosen && (jobs || lit === "failed") ? colour.failed : job.state === "running" ? colour.running : colour[job.makes];
        if (job.state === "waiting") {
          pen.strokeStyle = pen.fillStyle;
          pen.lineWidth = 1.5;
          pen.beginPath();
          pen.roundRect(left + column * pitch + 0.75, y + 0.75, size - 1.5, size - 1.5, radius);
          pen.stroke();
        } else put(left + column * pitch, y);
      }
      pen.globalAlpha = 1;
      if (moving || (lives && !still)) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [box, laid, lit, jobs, week, theme]);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!named || !laid || !box || event.pointerType === "touch") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const left = (box.width - laid.columns * laid.pitch) / 2;
    const column = Math.floor((event.clientX - bounds.left - left) / laid.pitch);
    const row = Math.floor((bounds.bottom - event.clientY) / laid.pitch);
    const square = laid.squares.find((one) => one.column === column && one.row === row);
    setUnder(square ? { square, x: left + (column + 0.5) * laid.pitch, y: box.height - (row + 1) * laid.pitch } : null);
  };

  return (
    <div aria-hidden className={cn("relative", className)}>
      <div className="relative h-full">
        <canvas ref={canvas} onPointerMove={point} onPointerLeave={() => setUnder(null)} onClick={() => under && onOpen?.(under.square.job.id)} className={cn("absolute inset-0 block size-full", under && onOpen && "cursor-pointer")} />
        {under && laid ? <span className="pointer-events-none absolute -translate-x-1/2 rounded-[3px] ring-[1.5px] ring-foreground" style={{ left: under.x, top: under.y + laid.pitch - sizeOf(laid.pitch), width: sizeOf(laid.pitch), height: sizeOf(laid.pitch) }} /> : null}
        {under && box ? (
          <div className="pointer-events-none absolute z-10 w-max -translate-x-1/2 -translate-y-full rounded-field border border-hairline bg-popover px-2.5 py-1.5 text-[12px] leading-[17px] shadow-float" style={{ left: Math.min(box.width - 110, Math.max(110, under.x)), top: under.y - 6 }}>
            <span className="block text-popover-foreground">{under.square.job.model}</span>
            <span className="block text-muted-foreground">{under.square.job.who}, {CLOCK.format(under.square.job.at)}{under.square.job.state === "succeeded" ? "" : `, ${under.square.job.state}`}</span>
          </div>
        ) : null}
      </div>
      {named ? (
        <div className="mt-2.5 grid h-4 grid-cols-7 text-center text-[11px] leading-4 text-subtle-foreground">
          {(week?.days.slice(0, 7) ?? []).map((day, index) => <span key={day}>{index === 6 ? "Today" : DAY.format(day + 43_200_000)}</span>)}
        </div>
      ) : null}
    </div>
  );
}

interface Kind {
  name: string;
  colour: string;
  /** Drawn as an outline, as the squares are. */
  hollow?: boolean;
}

/** The colours in use, named. Text and what has no kind of its own share one, so they share a name when both are there. */
function kindsIn({ jobs }: Week): Kind[] {
  const has = (test: (job: WeekJob) => boolean) => jobs.some(test);
  const plain = [has(({ makes }) => makes === "text") ? "Text" : "", has(({ makes }) => makes === "other") ? "Other" : ""].filter(Boolean);
  return [
    ...(has(({ makes }) => makes === "video") ? [{ name: "Video", colour: "var(--makes-video)" }] : []),
    ...(has(({ makes }) => makes === "image") ? [{ name: "Picture", colour: "var(--makes-image)" }] : []),
    ...(has(({ makes }) => makes === "audio") ? [{ name: "Audio", colour: "var(--makes-audio)" }] : []),
    ...(plain.length > 0 ? [{ name: plain.length > 1 ? "Text or other" : (plain[0] ?? ""), colour: "var(--subtle-foreground)" }] : []),
    ...(has(({ state }) => state === "running") ? [{ name: "Running", colour: "var(--brand)" }] : []),
    ...(has(({ state }) => state === "waiting") ? [{ name: "Waiting", colour: "var(--muted-foreground)", hollow: true }] : []),
  ];
}

/** What a square is, and what its colours mean. While a question lights some of them it says which. */
export function SkylineKey({ week, lit, className }: { week: Week | null; lit: Lit; className?: string }) {
  const kinds = week ? kindsIn(week) : [];
  return (
    <div aria-hidden className={cn("min-h-[18px] text-[12px] leading-[18px] text-muted-foreground", className)}>
      {week && week.jobs.length > 0 ? (
        <motion.div key={lit ?? "all"} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }} className="flex flex-wrap items-center gap-x-3.5">
          {lit ? (
            <span>{litWords(week, lit)}</span>
          ) : (
            <>
              <span>Each square is a job from the last 7 days</span>
              {kinds.map(({ name, colour, hollow }) => (
                <span key={name} className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-[2px] opacity-80" style={hollow ? { boxShadow: `inset 0 0 0 1.5px ${colour}` } : { background: colour }} />
                  {name}
                </span>
              ))}
            </>
          )}
        </motion.div>
      ) : null}
    </div>
  );
}

/** The tokens as the canvas can use them. */
function colours(node: HTMLElement) {
  const probe = document.createElement("span");
  // With a transition, however short, each colour would read as the one before it.
  probe.style.setProperty("transition", "none", "important");
  node.parentElement?.append(probe);
  const read = (value: string) => {
    probe.style.color = value;
    return getComputedStyle(probe).color;
  };
  const found = {
    video: read("var(--makes-video)"),
    image: read("var(--makes-image)"),
    audio: read("var(--makes-audio)"),
    text: read("var(--subtle-foreground)"),
    other: read("var(--subtle-foreground)"),
    failed: read("var(--destructive)"),
    running: read("var(--brand)"),
    ground: read("var(--hairline)"),
  };
  probe.remove();
  return found;
}

/** Changes when the theme does, so the squares are drawn again in its colours. */
function useThemeName(): string {
  const [name, setName] = useState("");
  useEffect(() => {
    const root = document.documentElement;
    const read = () => setName(root.dataset.theme ?? "");
    read();
    const watch = new MutationObserver(read);
    watch.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => watch.disconnect();
  }, []);
  return name;
}
