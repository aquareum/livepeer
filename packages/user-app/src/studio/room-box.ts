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
  return { x: (window.width - width) / 2, y: (window.height - height) / 2, width, height, radius: margin === 0 && width >= window.width - 1 ? 0 : 18 };
}
