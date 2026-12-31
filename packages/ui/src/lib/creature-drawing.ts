/**
 * The creature from Livepeer's icon, drawn on its grid of 17 by 12 squares with three more above for a hop. What it
 * is doing is said with its eyes, so an expression is only where they look, how open they are and how high its
 * head is. The move into a play button is the one in `brand/animation`.
 */
export const CREATURE_BOX = "0 -3 17 15";

export interface Pose {
  /** How far its eyes have become a play button, from 0 to 1. */
  play?: number;
  /** How far its head is raised, in squares. */
  lift?: number;
  /** Where it looks, in squares from the middle. */
  x?: number;
  y?: number;
  /** How open each eye is, in squares. */
  left?: number;
  right?: number;
  /** How far it leans to one side. */
  tilt?: number;
  /** How far the outer corners of its eyes droop. */
  droop?: number;
}

export type Mood = "rest" | "read" | "wait" | "make" | "long" | "check" | "ask" | "ready" | "fail";

/** How long its eyes are a play button for when something is ready. */
export const READY_MS = 2_700;

const clamp = (value: number) => Math.max(0, Math.min(1, value));
/** Everything moves in quarter squares, so its edges stay crisp. */
const quarter = (value: number) => Math.round(value * 4) / 4;

export function smooth(value: number): number {
  const at = clamp(value);
  return at < 0.5 ? 4 * at ** 3 : 1 - (2 - 2 * at) ** 3 / 2;
}

/** Its outline, as one path. */
export function creaturePath({ play = 0, lift = 0, x = 0, y = 0, left = 4, right = 4, tilt = 0, droop = 0 }: Pose = {}): string {
  const together = smooth(play / 0.85);
  const pointed = smooth((play - 0.2) / 0.8);
  let eyes = "";
  for (let column = 0; column < 8; column++) {
    const isLeft = column < 4;
    const height = quarter(Math.max(0.5, (isLeft ? left : right) - 2 * quarter(column * 0.25 * pointed)));
    const across = (isLeft ? 5 + quarter(2 * together) : 8 - quarter(together)) + column * 0.5 + quarter(x + tilt);
    const middle = 5 + y - lift / 2 + droop * (isLeft ? 1.5 - column : column - 5.5);
    eyes += `M${across} ${quarter(middle - height / 2)}h.5v${height}h-.5z`;
  }
  const lean = quarter(tilt);
  const head = `M${2 + lean} ${-lift}h13v2h-13zM${lean} ${2 - lift}h2v${6 + lift}h-2zM${15 + lean} ${2 - lift}h2v${6 + lift}h-2z`;
  return `${head}M0 8h17v2h-17zM0 10h2v2h-2zM5 10h2v2h-2zM10 10h2v2h-2zM15 10h2v2h-2z${eyes}`;
}

type Key = readonly [at: number, value: number];

/** A value that eases from one moment to the next. */
function along(time: number, keys: readonly Key[]): number {
  let from = keys[0] ?? [0, 0];
  for (const to of keys) {
    if (time < to[0]) return time <= from[0] ? from[1] : from[1] + ((to[1] - from[1]) * (1 - Math.cos((Math.PI * (time - from[0])) / (to[0] - from[0])))) / 2;
    from = to;
  }
  return from[1];
}

/** How open its eyes are as it blinks once in every `every` milliseconds. */
function open(time: number, every: number, length = 200): number {
  const at = time % every;
  return at > every - length ? Math.abs(1 - (2 * (at - every + length)) / length) : 1;
}

const both = (height: number) => ({ left: height, right: height });

/** Its eyes become a play button, and later eyes again. */
function playing(time: number, until: number): Pose {
  return {
    play: clamp((time - 130) / 450) - clamp((time - until - 80) / 450),
    lift: along(time, [[0, 0], [150, -0.5], [440, 2.5], [630, 2], [until, 2], [until + 100, 2.25], [until + 450, -0.25], [until + 600, 0]]),
  };
}

const MOODS: Record<Mood, (time: number) => Pose> = {
  rest: (time) => both(4 * open(time, 4_200)),
  // Along the lines, one after another.
  read: (time) => ({ x: -1.5 + 3 * Math.min(1, ((time % 1_150) / 1_150) * 1.25), y: 0.25 * (Math.floor(time / 1_150) % 3) - 0.25 }),
  wait: (time) => ({ y: 0.75, ...both(0.75 + 1.25 * (0.5 + 0.5 * Math.cos(time * 0.0021))) }),
  make: (time) => ({ x: Math.sin(time * 0.0019) * 1.25, y: 0.75, ...both(3 * open(time, 2_600)) }),
  long: (time) => ({ y: 0.75, ...both(2.25 * open(time, 5_200, 320)) }),
  check: (time) => ({ x: Math.sin(time * 0.0032) * 1.5, ...both(1.5) }),
  ask: (time) => ({ lift: along(time % 6_800, [[0, 0], [90, -0.5], [260, 1.75], [430, 0]]), left: 4 * open(time, 3_400), right: 2.25 * open(time, 3_400), y: -0.25 }),
  ready: (time) => (time < READY_MS ? playing(time, 2_000) : both(4 * open(time - READY_MS, 4_200))),
  fail: (time) => ({ tilt: along(time % 5_200, [[0, 0], [110, -0.75], [270, 0.75], [430, -0.5], [560, 0]]), y: 0.5, ...both(1.25), droop: 0.5 }),
};

/** The moment of each expression that says it without moving. */
const STILL: Record<Mood, number> = { rest: 0, read: 500, wait: 0, make: 0, long: 0, check: 480, ask: 1_000, ready: 1_200, fail: 2_000 };

/** How it stands `time` milliseconds into an expression. */
export const poseAt = (mood: Mood, time: number): Pose => MOODS[mood](time);
export const stillPose = (mood: Mood): Pose => poseAt(mood, STILL[mood]);

/** How it stands on the box: following what is being written, blinking now and then, or playing for a moment when pressed. */
export function boxPose(letters: number, time: number, pressed: number | null): Pose {
  if (pressed !== null) return playing(pressed, 1_400);
  if (letters === 0) return both(4 * open(time, 5_300));
  return { x: Math.min(1.5, -1.5 + letters / 16), y: 0.5, ...both(3.5 * open(time, 5_300)) };
}
/** How long a press on it lasts. */
export const PRESSED_MS = 2_000;
