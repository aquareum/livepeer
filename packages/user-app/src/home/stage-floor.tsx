"use client";

import { cn } from "@livepeer/ui";
import { useEffect, useRef } from "react";

/** The website's fine dots: squares of 2 pixels, 8 apart. */
export const DOT = 2;
export const PITCH = 8;

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** The same number between 0 and 1 for the same place every time. */
export function scatter(column: number, row: number): number {
  const n = Math.sin(column * 12.9898 + row * 78.233) * 43758.5453;
  return n - Math.floor(n);
}
const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** A dot of the floor where it is on the screen, and how bright. */
export interface FloorDot {
  x: number;
  y: number;
  alpha: number;
}

/** The floor as it was last drawn: for the first shot to be made from its dots, and for a conversation that opens over it. */
let last: { began: number; tint: string | null; at: number; dots: () => FloorDot[] } | null = null;
/** Long enough for one page to give way to the next. */
const RECENT_MS = 1_500;
export const floorIsHere = (): boolean => last !== null && performance.now() - last.at < RECENT_MS;
export const takeFloor = (): FloorDot[] => (last && floorIsHere() ? last.dots() : []);

/** Rows over which the dots thin out towards the words. */
const FEATHER = 7;
const FRAME_MS = 32;

export interface StageFloorProps {
  /** How much has been written, from 0 to 1. The light comes up with it. */
  lit?: number;
  /** A colour of the place itself, as #rrggbb, that the light takes on. Under a conversation it is the opening screen's. */
  tint?: string | null;
  lights?: "up" | "out";
  /** Under a conversation it stays as the opening screen left it. */
  held?: boolean;
  className?: string;
}

/**
 * The floor of an empty set: fine dots in a pool of light under the box, for a picture that hasn't been made yet. It
 * begins under whatever is marked `data-floor-edge` beside it.
 */
export function StageFloor({ lit = 0, tint: given = null, lights = "up", held = false, className }: StageFloorProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const tint = held ? (last?.tint ?? null) : given;
  const wanted = useRef({ lit, lights, tint });
  wanted.current = { lit: held ? 0 : lit, lights, tint };

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    const stage = element?.parentElement;
    if (!element || !context || !stage) return;
    const still = reducedMotion();
    const style = getComputedStyle(element);
    let width = 0;
    let height = 0;
    let scale = 1;
    let edge: number | null = held && last ? last.began : null;
    let at = element.getBoundingClientRect();
    let light = wanted.current.lit;
    let power = wanted.current.lights === "out" ? 0.3 : 1;

    const measure = () => {
      width = element.clientWidth;
      height = element.clientHeight;
      scale = Math.min(devicePixelRatio || 1, 2);
      element.width = width * scale;
      element.height = height * scale;
    };
    const edgeNow = () => {
      if (held && edge !== null) return edge;
      const mark = stage.querySelector("[data-floor-edge]") ?? stage.parentElement?.querySelector("[data-floor-edge]");
      return mark ? mark.getBoundingClientRect().bottom - at.top : height * 0.64;
    };
    /** How bright the dot at a place is, or 0 where there is none. */
    const level = (x: number, y: number, column: number, row: number, now: number): number => {
      const top = edge ?? 0;
      const k = scatter(column, row);
      if (k >= clamp(((y - top) / PITCH + 1.5) / FEATHER)) return 0;
      const across = (x - width / 2) / (width * (0.3 + 0.16 * light) + 90);
      const down = (y - top - 26) / ((height - top) * (0.62 + 0.3 * light) + 40);
      const pool = Math.exp(-1.5 * (across * across + down * down));
      const twinkle = still ? 0 : Math.sin(now * 0.0011 + k * 40) * 0.5 + 0.5;
      return power * clamp(0.035 + pool * (0.46 + 0.5 * light) * (0.62 + 0.38 * twinkle) + (k > 0.985 ? pool * 0.35 * twinkle : 0));
    };
    const each = (now: number, use: (x: number, y: number, alpha: number) => void) => {
      const left = Math.floor((width % PITCH) / 2) + 3;
      const first = Math.max(0, Math.floor(((edge ?? 0) - PITCH * 2) / PITCH));
      for (let row = first; row * PITCH < height - DOT; row++) {
        for (let column = 0; left + column * PITCH < width - DOT; column++) {
          const x = left + column * PITCH;
          const alpha = level(x, row * PITCH, column, row, now);
          if (alpha > 0) use(x, row * PITCH, alpha);
        }
      }
    };
    const report = () => {
      const dots: FloorDot[] = [];
      each(performance.now(), (x, y, alpha) => dots.push({ x: at.left + x, y: at.top + y, alpha }));
      return dots;
    };
    const paint = (now: number) => {
      at = element.getBoundingClientRect();
      const target = edgeNow();
      edge = edge === null || still ? target : edge + (target - edge) * 0.18;
      last = { began: target, tint: wanted.current.tint, at: now, dots: report };
      light += (wanted.current.lit - light) * (still ? 1 : 0.07);
      power += ((wanted.current.lights === "out" ? 0.3 : 1) - power) * (still ? 1 : 0.07);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.clearRect(0, 0, width, height);
      context.fillStyle = style.color;
      each(now, (x, y, alpha) => {
        context.globalAlpha = alpha;
        context.fillRect(x, y, DOT, DOT);
      });
    };

    measure();
    paint(performance.now());
    const resized = new ResizeObserver(() => {
      measure();
      paint(performance.now());
    });
    resized.observe(element);
    let drawn = 0;
    let frame = requestAnimationFrame(function draw(now) {
      frame = requestAnimationFrame(draw);
      // Nothing moves for reduced motion, but the theme, the words and the size still change.
      if (now - drawn < (still ? 250 : FRAME_MS)) return;
      drawn = now;
      paint(now);
    });
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
    };
  }, [held]);

  return (
    <canvas
      ref={canvas}
      aria-hidden
      data-stage-floor
      style={{ color: tint ? `color-mix(in srgb, var(--foreground) 45%, ${tint})` : "var(--foreground)" }}
      className={cn("pointer-events-none absolute inset-0 size-full transition-[color] duration-500", className)}
    />
  );
}
