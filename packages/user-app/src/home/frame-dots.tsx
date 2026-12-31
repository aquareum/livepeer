"use client";

import { cn } from "@livepeer/ui";
import { useEffect, useRef } from "react";

import { DOT, PITCH, reducedMotion, scatter } from "./stage-floor";

const FRAME_MS = 32;
/** With reduced motion nothing moves, but it still answers to a new size and to what is written. */
const STILL_MS = 250;
const clamp = (value: number) => Math.max(0, Math.min(1, value));

/**
 * An empty frame: the same dots on the same grid that a shot is made from, lit from below, so that what is made comes
 * out of what was already there. Around anything marked `data-clear` in the frame they step back, so words read.
 */
export function FrameDots({ lit = 0, sound = false, strength = 1, className }: {
  /** How much has been written, from 0 to 1. */
  lit?: number;
  /** A line across the middle, for something to be heard. */
  sound?: boolean;
  strength?: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const now = useRef({ lit, strength });
  now.current = { lit, strength };
  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    const frame = canvas?.parentElement;
    if (!canvas || !context || !frame) return;
    const still = reducedMotion();
    const ink = getComputedStyle(canvas);
    let light = now.current.lit;
    const paint = (at: number) => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const scale = Math.min(devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
      }
      light += (now.current.lit - light) * (still ? 1 : 0.07);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.clearRect(0, 0, width, height);
      context.fillStyle = ink.color;
      const columns = Math.max(1, Math.round(width / PITCH));
      const rows = Math.max(1, Math.round(height / PITCH));
      const [across, down] = [width / columns, height / rows];
      const place = canvas.getBoundingClientRect();
      const clear = [...frame.querySelectorAll("[data-clear]")].map((element) => element.getBoundingClientRect()).map((box) => ({ x: box.left - place.left, y: box.top - place.top, w: box.width, h: box.height }));
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
          const x = (column + 0.5) * across;
          const y = (row + 0.5) * down;
          const k = scatter(column, row);
          const twinkle = still ? 0.5 : Math.sin(at * 0.0011 + k * 40) * 0.5 + 0.5;
          let alpha: number;
          if (sound) {
            const swell = 0.5 + 0.5 * Math.sin(column * 0.31 + (still ? 0 : at * 0.0009)) * Math.sin(column * 0.13 - (still ? 0 : at * 0.0006));
            const reach = 0.7 + swell * (1.5 + 4.5 * light) * Math.sin(Math.PI * (x / width));
            const off = Math.abs(row - (rows - 1) / 2);
            alpha = off <= reach ? 0.34 + 0.4 * light + 0.16 * twinkle : 0.05;
          } else {
            const dx = (x - width / 2) / (width * (0.42 + 0.2 * light));
            const dy = (height - y) / (height * (0.62 + 0.5 * light));
            const pool = Math.exp(-1.4 * (dx * dx + dy * dy));
            alpha = 0.07 + pool * (0.44 + 0.4 * light) * (0.62 + 0.38 * twinkle);
          }
          for (const box of clear) {
            const away = Math.hypot(Math.max(box.x - x, 0, x - box.x - box.w), Math.max(box.y - y, 0, y - box.y - box.h));
            alpha *= clamp((away - 6) / 34);
          }
          if (alpha <= 0.01) continue;
          context.globalAlpha = clamp(alpha * now.current.strength);
          context.fillRect(x - DOT / 2, y - DOT / 2, DOT, DOT);
        }
      }
    };
    let drawn = 0;
    let request = 0;
    const draw = (at: number) => {
      request = requestAnimationFrame(draw);
      if (at - drawn < (still ? STILL_MS : FRAME_MS)) return;
      drawn = at;
      paint(at);
    };
    // Nothing is drawn while it is scrolled away.
    const seen = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(request);
      if (entry?.isIntersecting) request = requestAnimationFrame(draw);
    });
    seen.observe(canvas);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(request);
    };
  }, [sound]);
  return <canvas ref={ref} aria-hidden className={cn("pointer-events-none absolute inset-0 size-full text-foreground", className)} />;
}
