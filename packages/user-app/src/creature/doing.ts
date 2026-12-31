import type { AgentMessage, AgentStep, Generation } from "@livepeer/api-client/types";
import type { Mood } from "@livepeer/ui";

export interface Doing {
  mood: Mood;
  /** The same thing in a few words. */
  says: string;
  /** When what is being made was asked for, once it is being made. */
  since: string | null;
  /** How far along it is, from 0 to 1, when whoever makes it says. */
  progress: number | null;
}

/** Seconds of making after which it settles down to wait, and a clock shows. */
export const LONG_SECONDS = 20;

const WATCHES = /understanding|detect|segment|caption|transcri/;
const SOUND = /music|sfx|tts|speech|audio/;
const PICTURE = /to-image|image-edit/;
const VIDEO = /to-video|video-edit|restyle|upscale/;

const NOUN = { video: "shot", image: "picture", audio: "sound" } as const;
const ENDED: ReadonlySet<Generation["state"]> = new Set(["succeeded", "failed"]);

const at = (mood: Mood, says: string): Doing => ({ mood, says, since: null, progress: null });

function onStep(step: Pick<AgentStep, "kind" | "app"> | undefined, noun: string): Doing {
  if (!step || step.kind === "plan") return at("read", "Reading your idea");
  if (step.kind === "review") return at("check", `Checking the ${noun}`);
  const app = step.app ?? "";
  if (WATCHES.test(app)) return at("check", "Watching the video");
  if (SOUND.test(app)) return at("make", "Making the sound");
  if (PICTURE.test(app)) return at("make", "Making the picture");
  if (VIDEO.test(app)) return at("make", "Making the shot");
  if (app.includes("compose")) return at("make", "Putting it together");
  return at("make", "Setting it up");
}

/**
 * What the agent is doing in a turn, for the creature's expression and the line beside it. It follows the turn's own
 * steps, and what the turn makes for as long as that takes, which may be long after the reply. Null once it is over.
 * `seconds` is how long ago what is being made was asked for.
 */
export function doingNow(message: Pick<AgentMessage, "state" | "steps" | "generation_ids">, generations: ReadonlyArray<Pick<Generation, "state" | "progress" | "created_at" | "request">>, seconds: (since: string) => number): Doing | null {
  const open = generations.filter(({ state }) => !ENDED.has(state));
  const kind = (open[0] ?? generations[0])?.request.kind;
  const noun = kind ? `${NOUN[kind]}${generations.length > 1 ? "s" : ""}` : "shot";
  const making = open.find(({ state }) => state === "running");
  if (making) {
    const long = seconds(making.created_at) >= LONG_SECONDS;
    return { mood: long ? "long" : "make", says: `Making the ${noun}`, since: making.created_at, progress: making.progress };
  }
  // Work that is only waiting because an earlier step isn't over yet is said by that step.
  const step = message.steps.find(({ state }) => state === "running");
  const makes = step?.kind === "tool" && (PICTURE.test(step.app ?? "") || VIDEO.test(step.app ?? ""));
  const reached = message.state !== "working" || makes;
  if (open.length > 0 && reached) return at("wait", "Waiting its turn");
  if (message.state !== "working") return null;
  // Whether it waits or is being made is known a moment after it is asked for, and it is looked over once it is made.
  if (makes && generations.length < message.generation_ids.length) return at("make", "Setting it up");
  if (makes && generations.length > 0) return at("check", `Checking the ${noun}`);
  return onStep(step, noun);
}

const READY = { video: "Ready to watch", image: "Ready to see", audio: "Ready to hear" } as const;

/** How a turn that is over stands: what it asks, or how what it made came out. `arrived` is that it was just finished, in view. */
export function doneWith(message: Pick<AgentMessage, "text" | "generation_ids">, generations: ReadonlyArray<Pick<Generation, "state" | "failure" | "request">>, arrived: boolean): Doing {
  const made = generations.find(({ state }) => state === "succeeded");
  if (made) return arrived ? at("ready", READY[made.request.kind]) : at("rest", "");
  if (generations.length > 0) return generations.every(({ failure }) => failure?.code === "cancelled") ? at("rest", "Cancelled") : at("fail", "That didn’t finish");
  if (message.generation_ids.length === 0 && /\?(\s|$)/.test(message.text ?? "")) return at("ask", "A question for you");
  return at("rest", "");
}
