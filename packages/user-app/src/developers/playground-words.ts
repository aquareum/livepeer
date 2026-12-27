import { MEDIUMS, type Shape } from "../studio/mediums";

/** A request for a picture or a video, as the form asks for it. */
export interface Words {
  prompt: string;
  shape: Shape;
  /** Null for a picture. */
  seconds: number | null;
}

const SHAPES = MEDIUMS.video.aspects ?? [];
const LENGTHS = MEDIUMS.video.modes[0]?.durations ?? [];

/** The request as written, or null when it isn't a JSON object. */
export function parseRequest(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** What the form shows of a request. Anything else in it stays there, and is sent. */
export function wordsOf(request: Record<string, unknown>): Words {
  const { prompt, aspect, duration_seconds: seconds } = request;
  return {
    prompt: typeof prompt === "string" ? prompt : "",
    shape: SHAPES.find((shape) => shape === aspect) ?? "16:9",
    seconds: typeof seconds === "number" ? seconds : null,
  };
}

const after = <T>(list: readonly T[], value: T): T => list[(list.indexOf(value) + 1) % list.length] ?? value;

export const nextShape = (shape: Shape): Shape => after(SHAPES, shape);
export const nextLength = (seconds: number): number => after(LENGTHS, seconds);
