"use client";

import { useEffect, useRef } from "react";

import { smooth } from "../creature/drawing";
import { DOT, PITCH, reducedMotion, scatter, takeFloor, type FloorDot } from "../home/stage-floor";

/** How long a dot takes from the floor to the frame, and how long a picture takes to come out of them. */
const FLIGHT_MS = 820;
const DEVELOP_MS = 1_900;
/** How long to wait for the picture's first frame before showing it without this. */
const PATIENCE_MS = 4_000;

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const mix = (from: number, to: number, at: number) => from + (to - from) * at;

export type Dots = "waiting" | "making" | "slow" | "arrived";

/** The dots a shot is made from: the floor's, or for a later one some that rise from the box. */
function sources(count: number): FloorDot[] {
  const floor = takeFloor();
  const box = document.querySelector("[data-composer]")?.getBoundingClientRect();
  // The box stands on the floor, so a dot under it isn't seen until it has left.
  const under = ({ x, y }: FloorDot) => box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom;
  if (floor.length > 0) {
    return Array.from({ length: count }, (_, at) => {
      const dot = floor[Math.floor(scatter(at, 7) * floor.length)] as FloorDot;
      return under(dot) ? { ...dot, alpha: 0 } : dot;
    });
  }
  if (!box) return [];
  return Array.from({ length: count }, (_, at) => ({ x: box.left + 20 + scatter(at, 3) * (box.width - 40), y: box.top + scatter(at, 5) * 30, alpha: 0 }));
}

/** A sheet over the whole window, for dots on their way from one place to another. */
function sheet(): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } | null {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return null;
  const scale = Math.min(devicePixelRatio || 1, 2);
  canvas.width = innerWidth * scale;
  canvas.height = innerHeight * scale;
  Object.assign(canvas.style, { position: "fixed", inset: "0", width: "100vw", height: "100vh", pointerEvents: "none", zIndex: "20" });
  canvas.setAttribute("aria-hidden", "true");
  context.scale(scale, scale);
  document.body.append(canvas);
  return { canvas, context };
}

/** What there is to see under the dots, once enough of it is here to be drawn. Null when it is neither a picture nor a video. */
function pictureUnder(frame: HTMLElement): { ready: () => boolean; source: HTMLImageElement | HTMLVideoElement; width: () => number; height: () => number } | null {
  const source = frame.querySelector<HTMLImageElement | HTMLVideoElement>("img, video");
  if (source instanceof HTMLVideoElement) return { source, ready: () => source.readyState >= 2, width: () => source.videoWidth, height: () => source.videoHeight };
  if (source instanceof HTMLImageElement) return { source, ready: () => source.complete && source.naturalWidth > 0, width: () => source.naturalWidth, height: () => source.naturalHeight };
  return null;
}

/**
 * The frame of a shot while it is made. Dots come from the floor to fill it, move like light over water, settle when
 * it takes long, and at the end each grows into a square of the picture before it sharpens. It lies over the picture,
 * which is under it from the moment there is one. Nothing travels for reduced motion.
 */
export function ShotDots({ state, travels, onRevealed, onDone }: {
  state: Dots;
  /** Whether it was only just asked for, so its dots are seen to come. */
  travels: boolean;
  /** The picture may show from under it. */
  onRevealed: () => void;
  onDone: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const now = useRef({ state, onRevealed, onDone });
  now.current = { state, onRevealed, onDone };
  const starts = useRef(travels);

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    const frame = canvas?.parentElement;
    if (!canvas || !context || !frame) return;
    const still = reducedMotion();
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const scale = Math.min(devicePixelRatio || 1, 2);
    canvas.width = width * scale;
    canvas.height = height * scale;
    context.scale(scale, scale);
    const columns = Math.max(1, Math.round(width / PITCH));
    const rows = Math.max(1, Math.round(height / PITCH));
    const across = width / columns;
    const down = height / rows;
    const full = Math.max(across, down) + 0.6;
    const small = document.createElement("canvas");
    small.width = columns;
    small.height = rows;
    const pixels = small.getContext("2d");

    const ink = getComputedStyle(canvas);
    const ground = getComputedStyle(frame);
    let calm = now.current.state === "making" ? 0 : 1;
    let clock = 0;
    let before = 0;
    let doneSince: number | null = null;
    let developing: number | null = null;
    let revealed = false;
    let picture: ReturnType<typeof pictureUnder> = null;
    let request = 0;
    const drawn = () => {
      try {
        if (!picture?.ready() || !pixels) return false;
        // The part of it that fills the frame, as it is shown.
        const [w, h] = [picture.width(), picture.height()];
        const fill = Math.max(columns / w, rows / h);
        pixels.drawImage(picture.source, (w - columns / fill) / 2, (h - rows / fill) / 2, columns / fill, rows / fill, 0, 0, columns, rows);
        return true;
      } catch {
        return false;
      }
    };
    const finish = () => {
      if (!revealed) now.current.onRevealed();
      now.current.onDone();
    };

    const paint = (at: number) => {
      context.globalAlpha = 1;
      context.clearRect(0, 0, width, height);
      calm += ((now.current.state === "making" ? 0 : 1) - calm) * 0.04;
      clock += (before ? at - before : 0) * (1 - 0.72 * calm);
      before = at;
      let has = false;
      if (now.current.state === "arrived") {
        doneSince ??= at;
        picture ??= pictureUnder(frame);
        has = drawn();
        // Without anything to draw it from, the dots only give way to it.
        if (developing === null && (has || !picture || at - doneSince > PATIENCE_MS)) developing = has ? at : at - DEVELOP_MS / 2;
      }
      const progress = developing === null ? 0 : (at - developing) / DEVELOP_MS;
      if (progress >= 1 || (still && developing !== null)) return finish();
      if (progress > 0.5 && !revealed) {
        revealed = true;
        now.current.onRevealed();
      }
      context.imageSmoothingEnabled = false;
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
          const k = scatter(column, row);
          const x = (column - columns / 2) / columns;
          const y = (row - rows / 2) / rows;
          const out = Math.sqrt(x * x + y * y) * 1.3;
          if (progress > 0.5 && clamp((progress - 0.52) / 0.46) > k * 0.62 + out * 0.38) continue;
          const left = column * across;
          const top = row * down;
          const grown = has ? smooth((progress - (k * 0.16 + out * 0.16)) / 0.2) : 0;
          if (progress > 0.5) {
            context.globalAlpha = 1;
            context.fillStyle = ground.backgroundColor;
            context.fillRect(left, top, across + 0.5, down + 0.5);
          }
          const size = mix(DOT, full, grown);
          const [cx, cy] = [left + (across - size) / 2, top + (down - size) / 2];
          if (grown > 0) {
            context.globalAlpha = mix(0.34, 1, grown);
            context.drawImage(small, column, row, 1, 1, cx, cy, size, size);
          }
          const wave = still ? 0.5 : 0.5 + 0.5 * Math.sin(clock * 0.0032 - out * 9 + k * 1.6);
          const light = (0.14 + (0.5 - 0.26 * calm) * wave * wave) * (1 - Math.min(1, grown * 2));
          if (light <= 0) continue;
          context.globalAlpha = light;
          context.fillStyle = ink.color;
          context.fillRect(cx, cy, size, size);
        }
      }
      request = requestAnimationFrame(paint);
    };

    const coming = starts.current && !still && now.current.state !== "arrived" ? sources(columns * rows) : [];
    const over = coming.length > 0 ? sheet() : null;
    if (!over) {
      request = requestAnimationFrame(paint);
      return () => cancelAnimationFrame(request);
    }
    const leaves = performance.now();
    const middle = innerWidth / 2;
    request = requestAnimationFrame(function fly(at) {
      over.context.clearRect(0, 0, innerWidth, innerHeight);
      over.context.fillStyle = ink.color;
      // The conversation may be scrolling, so where they are going is asked each time.
      const goal = canvas.getBoundingClientRect();
      let flying = 0;
      coming.forEach((from, index) => {
        const column = index % columns;
        const row = Math.floor(index / columns);
        const x = goal.left + column * across + across / 2 - 1;
        const y = goal.top + row * down + down / 2 - 1;
        const wait = 80 + (Math.abs(x - middle) / innerWidth) * 360 + scatter(column, row) * 300;
        const way = smooth((at - leaves - wait) / FLIGHT_MS);
        if (way < 1) flying++;
        over.context.globalAlpha = mix(from.alpha, 0.34, way);
        over.context.fillRect(mix(from.x, x, way), mix(from.y, y, way) - Math.sin(Math.PI * way) * (10 + scatter(row, column) * 46), DOT, DOT);
      });
      if (flying > 0) {
        request = requestAnimationFrame(fly);
        return;
      }
      over.canvas.remove();
      starts.current = false;
      paint(at);
    });
    return () => {
      cancelAnimationFrame(request);
      over.canvas.remove();
    };
  }, []);

  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 z-[1] size-full text-foreground" />;
}
