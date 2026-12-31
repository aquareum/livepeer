import type { Shape } from "./mediums";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}

const RATIO: Record<Shape, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };
const PHONE = 768;
const MARGIN = 32;

/** Where a shot goes when the lights are down: as large as the window lets it be, and from edge to edge on a phone. */
export function roomBox(shape: Shape, window: { width: number; height: number }): Box {
  const margin = window.width < PHONE ? 0 : MARGIN;
  const width = Math.min(window.width - margin * 2, (window.height - margin * 2) * RATIO[shape]);
  const height = width / RATIO[shape];
  return { x: (window.width - width) / 2, y: (window.height - height) / 2, width, height, radius: margin === 0 && width >= window.width - 1 ? 0 : 16 };
}

/** What is said beside or under something being looked at, and how much room that takes. */
const PHONE_WORDS = 218;
const WORDS = 186;
const BESIDE = 400;
const SMALLEST = 120;

export interface LookBox extends Box {
  /** The words are beside it and not under it, which leaves a tall picture its height. */
  beside: boolean;
}

/** Where something from the library goes: as large as it can be with room for its words. `ratio` is its width over its height. */
export function lookBox(ratio: number, window: { width: number; height: number }): LookBox {
  const phone = window.width < PHONE;
  const beside = !phone && ratio < 1.2;
  const top = phone ? 60 : beside ? 40 : 48;
  const foot = phone ? PHONE_WORDS : beside ? 40 : WORDS;
  const across = phone ? (ratio < 1 ? window.width - 40 : window.width) : beside ? window.width - BESIDE - 120 : window.width - 176;
  const height = Math.max(SMALLEST, Math.min(window.height - top - foot, across / ratio));
  const width = height * ratio;
  const space = beside ? window.width - BESIDE : window.width;
  return { x: (space - width) / 2, y: top + Math.max(0, (window.height - top - foot - height) / 2), width, height, radius: phone && width >= window.width - 1 ? 0 : 16, beside };
}
