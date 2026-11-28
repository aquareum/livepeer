import { completeRoute, routeAsText, type AgentRoute, type RouteOptions, type RouterTurn } from "../agent/route";
import type {
  AgentMessage,
  AgentStep,
  CharacterCast,
  Conversation,
  ConversationSummary,
  MediaItem,
  Message,
  SendMessageInput,
  VideoAnalysis,
} from "../types";
import { readStoredCharacter } from "./characters";
import { listStoredMedia } from "./library";
import { analyseStoredVideo } from "./live";
import type { Owner } from "./shared";
import { createStoredGeneration } from "./store";

interface ScriptedStep extends Omit<AgentStep, "state"> {
  ms: number;
}

interface StoredTurn {
  message: AgentMessage;
  script: ScriptedStep[];
  reply: string;
  analysis: VideoAnalysis | null;
  startedAt: number;
  /** When, into the turn, its generations begin. */
  generateAt: number;
  /** The turn as the language model reads it back. Null while it is being decided, and when the model failed. */
  said: string | null;
}

interface StoredConversation {
  id: string;
  title: string;
  updatedAt: number;
  messages: Message[];
  turns: Map<string, StoredTurn>;
  /** What the mock agent last asked, so the answer is read as the rest of that request. */
  asked: Asked | null;
  /** Whose chat it is: null in a personal account, or a member's own inside a workspace. */
  home: ConversationHome | null;
}

/** A chat in a workspace belongs to one member there, and what it makes goes to the workspace's library. */
export interface ConversationHome extends Owner {
  userId: string;
}

const sameHome = (a: ConversationHome | null, b: ConversationHome | null) => (a?.scope ?? null) === (b?.scope ?? null) && (a?.userId ?? null) === (b?.userId ?? null);

const conversations = new Map<string, StoredConversation>();
let sequence = 0;

function id(prefix: string): string {
  sequence += 1;
  return `${prefix}_${Date.now().toString(36)}${sequence.toString(36)}`;
}

const VIDEO = /video|shot|film|footage|clip|animate|scene|camera|drone|tracking|timelapse|macro/i;
const PRODUCTION = /script|storyboard|\bfilm\b|trailer|advert|commercial|\d+[- ]second|scenes/i;
/** Words for a still, and the words that mean it should move after all. */
const PICTURE = /\b(image|picture|photo|photograph|poster|illustration|drawing|painting|sketch|logo|icon|portrait|wallpaper)\b/i;
const MOTION = /video|animate|clip|footage|trailer|advert|commercial|storyboard|moving|in motion/i;
/** Talk, not a request: a question or a greeting. Asking for something to be made is still a request. */
const TALK = /\?\s*$|^(hi|hello|hey|thanks|thank you|who|what|why|how|when|where|which|can|could|should|would|is|are|do|does|tell me|explain)\b/i;
const MAKE = /\b(make|create|generate|draw|design|paint|animate|show me|film|shoot)\b/i;
const WHAT_CAN_YOU_DO = /what (can|do) you (do|make)|what are you for|how do(es)? (you|this) work/i;
/** A request that names the kind of thing and nothing about it, such as a starting point sent as it is. */
const OPENER = /^(i'd like to |i want to |let's |help me )?(make|create|animate|understand|watch|restyle)\s+(a|an|my)\s+(video|image|photo|picture|live camera|camera)\.?$/i;
/** What a client sends when a picture is attached with no words. */
const PICTURE_ALONE = "Bring this picture to life.";
const UNDERSTAND = /summari[sz]e|find (every|the|all)|moments|timestamps|what happens|describe this/i;

function step(kind: AgentStep["kind"], title: string, detail: string, app: string | null, ms: number): ScriptedStep {
  return { id: id("stp"), kind, title, detail, app, ms };
}

/** Asked when a scene is described with no word on whether it should be a picture or a video. */
const EITHER = "either";

/** What the agent asks before making anything, by capability. */
const QUESTIONS: Record<string, string> = {
  "text-to-video":
    "Happy to. What should it show? Give me the subject, what happens and where, and I'll add the lens, light and movement. Say so if you want a particular length or shape.",
  "text-to-image":
    "Happy to. What should the picture show? Give me the subject and the setting, and I'll add the light and composition. Say so if you want a particular shape.",
  "image-to-video":
    "Which picture, and what should move? Add one with the plus button, or put a character in it and I'll start from their portrait. You can also describe the picture and I'll draw the first frame before animating it.",
  "video-understanding":
    "Attach a video or paste a link and I'll go through it. I can summarise it, list the key moments with timestamps, and find every shot that matches a description.",
  "live-video-to-video":
    "What should your camera look like? Describe the look, such as a medium, a palette or an era, and I'll write the restyle for you to take live in the studio.",
  [EITHER]: "Should that be a picture or a video? A picture is quick and costs little, and I can animate it afterwards.",
};

/** The capability an opener is about: the one picked with it, or the one its words name. */
function openerKind(input: SendMessageInput): string | null {
  const text = input.text.trim();
  if (!OPENER.test(text)) return null;
  const named = /camera/i.test(text)
    ? "live-video-to-video"
    : /understand|watch/i.test(text)
      ? "video-understanding"
      : /image|photo|picture/i.test(text)
        ? /animate/i.test(text) ? "image-to-video" : "text-to-image"
        : "text-to-video";
  const kind = input.app ?? named;
  return kind in QUESTIONS ? kind : named;
}

/** The character a request puts on screen, if it names one that exists. */
function castFor(input: SendMessageInput, scope: string | null): CharacterCast | null {
  const character = input.character_slug ? readStoredCharacter(input.character_slug, scope) : null;
  return character ? { slug: character.slug, name: character.name, image: character.image } : null;
}

/** What a turn does, as a timed script. The shape is what the real agent will report. */
interface Planned {
  script: ScriptedStep[];
  reply: string;
  /** How many things the turn makes, of which kind, with which capability, from which prompt. */
  generate: number;
  kind: "video" | "image";
  app: string;
  prompt: string;
  analysis?: VideoAnalysis;
}

const short = (text: string) => (text.length > 80 ? `${text.slice(0, 77)}…` : text);
const nothingMade = (input: SendMessageInput) => ({ generate: 0, kind: "video" as const, app: input.app ?? "text-to-video", prompt: input.text });

/**
 * What was attached or cast decides the turn before any words are read: a picture is a first frame, a video is
 * something to watch, a character is someone to put on screen. Null when the words have to decide.
 */
function fromWhatWasGiven(input: SendMessageInput, cast: CharacterCast | null, scope: string | null, uploads: MediaItem[]): Planned | null {
  const subject = short(input.text);
  const spec = `${input.duration_seconds}s, ${input.aspect}`;
  const attached = [...uploads, ...listStoredMedia({}, scope)].find((item) => input.attachment_ids?.includes(item.id));
  const link = /https?:\/\/\S+/.exec(input.text)?.[0];

  // A picture is something to start a shot from, not something to watch.
  const picture = attached?.kind === "image" ? attached : undefined;
  if (picture) {
    const moves = UNDERSTAND.test(input.text) || input.text === PICTURE_ALONE ? "a slow push in, with the light and anything loose in the frame moving a little" : subject;
    return {
      generate: 1,
      kind: "video",
      app: "image-to-video",
      prompt: input.text,
      script: [
        step("plan", "Start from your picture", `“${picture.title}” is the first frame, so the shot opens exactly as the picture looks.`, null, 1000),
        step("tool", "Write the shot prompt", `Described what moves: ${moves}.`, "chat", 1500),
        step("tool", "Generate the shot", spec, "image-to-video", 10400),
        step("review", "Check it against the picture", "Compared the first frame and the subject with your picture. They match.", "video-understanding", 1800),
      ],
      reply: `Here's “${picture.title}” in motion. It opens on your picture and I checked the subject held. Tell me what should move differently, or open it in the studio to extend it.`,
    };
  }

  if (attached || link) {
    const name = attached ? `“${attached.title}”` : "the linked video";
    const analysis = analyseStoredVideo(name, input.text);
    return {
      ...nothingMade(input),
      analysis,
      script: [
        step("tool", "Watch the video", attached ? `${attached.duration_seconds ?? 0}s from your library.` : `Fetched ${link}.`, "video-understanding", 2600),
        step("tool", "Mark the key moments", "Noted where the framing, subject or light changes.", "video-understanding", 1600),
      ],
      reply: `${analysis.summary} Pick a moment to restyle or extend it in the studio, or ask me something more specific about it.`,
    };
  }

  if (cast) {
    const shots = PRODUCTION.test(input.text) ? 3 : 1;
    const start = cast.image ? `${cast.name}'s portrait is the first frame, so the face holds from shot to shot` : `${cast.name} has no portrait yet, so I described them in full`;
    return {
      generate: shots,
      kind: "video",
      app: "image-to-video",
      prompt: input.text,
      script: [
        step("plan", `Cast ${cast.name}`, `${start}. Their description sets how they move and react.`, null, 1100),
        step("tool", "Write the shot prompt", `Put ${cast.name} in “${subject}”, in character, with lens, light and movement added.`, "chat", 1500),
        step("tool", shots > 1 ? "Generate three shots" : "Generate the shot", shots > 1 ? `Each ${spec}, all starting from the same portrait.` : spec, "image-to-video", shots > 1 ? 9000 : 10400),
        step("review", `Check it's still ${cast.name}`, "Compared face, hair and wardrobe with the portrait, frame by frame. They match.", "video-understanding", 1800),
      ],
      reply: `Here's ${cast.name}${shots > 1 ? " across three shots" : ""}. I checked ${shots > 1 ? "every shot" : "the shot"} against the portrait before showing it. Open it in the studio to refine it, or tell me what ${cast.name} should do next.`,
    };
  }

  return null;
}

/** What the agent last asked, so the answer is read as the rest of that request. */
interface Asked {
  /** The capability asked about, or `EITHER` when the question was picture or video. */
  app: string;
  /** What was described before the question, when the question was which kind of thing to make of it. */
  subject: string | null;
}

/**
 * The mock agent's decision, from the words alone. It stands in for the language model in tests, CI and
 * mock-only mode, and makes the same five choices the model is asked to make.
 */
function routeFromWords(input: SendMessageInput, asked: Asked | null): { route: AgentRoute; asks?: Asked } {
  const text = input.text.trim();

  const opener = openerKind(input);
  if (opener) return { route: { action: "ask", text: QUESTIONS[opener] ?? "" }, asks: { app: opener, subject: null } };

  // An answer to "picture or video?" settles what to make of the scene described before it.
  if (asked?.app === EITHER && asked.subject) {
    if (MOTION.test(text) || /\bshot\b/i.test(text)) return { route: { action: "video", prompt: asked.subject } };
    if (PICTURE.test(text) || /\bstill\b/i.test(text)) return { route: { action: "image", prompt: asked.subject } };
  }
  // An answer to "what should it show?" is the rest of the request the agent asked about.
  if (asked?.app === "text-to-image") return { route: { action: "image", prompt: text } };
  if (asked && /-to-video$/.test(asked.app)) return { route: { action: "video", prompt: text } };

  if (UNDERSTAND.test(text)) {
    return {
      route: {
        action: "reply",
        text: "Attach a video or paste a link and I'll go through it. I can summarise it, list the key moments with timestamps, find every shot that matches a description, and hand any moment to the studio to restyle or extend.",
      },
    };
  }

  // A capability picked in the composer wins over anything read from the words.
  if (input.app === "text-to-image") return { route: { action: "image", prompt: text } };
  if (input.app !== null && /video/.test(input.app)) return { route: { action: PRODUCTION.test(text) ? "film" : "video", prompt: text } };

  if (TALK.test(text) && !MAKE.test(text)) {
    return {
      route: {
        action: "reply",
        text: WHAT_CAN_YOU_DO.test(text)
          ? "I make videos and pictures from a description, start a shot from a picture or a character's portrait, and go through a video you attach to summarise it or find moments. Tell me what you want to see and I'll ask about anything that's missing."
          : "I can help with that. If you want it on screen, describe the shot — subject, movement, light — and I'll generate it, or attach a video and I'll work from what's in it.",
      },
    };
  }

  if (PICTURE.test(text) && !MOTION.test(text)) return { route: { action: "image", prompt: text } };
  if (PRODUCTION.test(text)) return { route: { action: "film", prompt: text } };
  if (VIDEO.test(text)) return { route: { action: "video", prompt: text } };

  // A scene with no word on what to make of it. A video costs far more than a picture, so ask.
  return { route: { action: "ask", text: QUESTIONS[EITHER] ?? "" }, asks: { app: EITHER, subject: text } };
}

/** Carries a route out as a turn. A choice this instance can't make is answered in words, and nothing is made. */
function carryOut(route: AgentRoute, input: SendMessageInput, can: RouteOptions): Planned {
  const spec = `${input.duration_seconds}s, ${input.aspect}`;

  if (route.action === "reply") {
    return { ...nothingMade(input), script: [step("plan", "Think it through", "No generation needed for this one.", null, 1200)], reply: route.text };
  }

  if (route.action === "ask") {
    return {
      ...nothingMade(input),
      script: [step("plan", "Read the request", "There isn't enough to start from yet, so I'll ask before spending anything.", null, 900)],
      reply: route.text,
    };
  }

  if (route.action === "image") {
    if (!can.image) {
      return { ...nothingMade(input), script: [step("plan", "Read the request", "Pictures aren't offered here.", null, 900)], reply: "Pictures aren't offered here, so I haven't made one. I can make it as a video if you tell me what should move." };
    }
    return {
      generate: 1,
      kind: "image",
      app: "text-to-image",
      prompt: route.prompt,
      script: [
        step("plan", "Choose a capability", "text-to-image fits a single still, and costs far less than a shot.", null, 900),
        step("tool", "Write the picture prompt", `Kept your wording and added light and composition for “${short(route.prompt)}”.`, "chat", 1300),
        step("tool", "Generate the picture", input.aspect, "text-to-image", 4200),
      ],
      reply: "Here's the picture. Tell me what to change, open it in the studio to refine it, or ask me to animate it.",
    };
  }

  if (!can.video) {
    return { ...nothingMade(input), script: [step("plan", "Read the request", "Videos aren't offered here.", null, 900)], reply: "Videos aren't offered here, so I haven't made one. I can make it as a picture if that would help." };
  }

  if (route.action === "film") {
    return {
      generate: 3,
      kind: "video",
      app: input.app ?? "text-to-video",
      prompt: route.prompt,
      script: [
        step("plan", "Plan the job", "Script, storyboard, three shots, a score, then assembly. I'll check each shot before moving on.", null, 1400),
        step("tool", "Write the script", "Three beats: establish, show the detail, resolve.", "chat", 2200),
        step("tool", "Draw the storyboard", "One frame per beat, to lock framing before spending on video.", "text-to-image", 2600),
        step("tool", "Generate three shots", `Each ${spec}, using the storyboard frames as first frames.`, "image-to-video", 9000),
        step("review", "Review the shots", "Watched each one back. Shot 2 drifted off the storyboard, so I regenerated it once.", "video-understanding", 2400),
        step("tool", "Compose the score", "Sparse piano that builds once, cut to the edit length.", "music", 2200),
        step("tool", "Assemble the cut", "Shots in order, score underneath, levels normalised.", "media/ffmpeg-compose", 1800),
      ],
      reply:
        "Here are the three shots in story order, with the score laid under the assembled cut. The second shot is a retake: the first attempt lost the framing from the storyboard. Open any shot in the studio to refine it, or tell me what to change and I'll redo just that part.",
    };
  }

  const app = input.app ?? "text-to-video";
  return {
    generate: 1,
    kind: "video",
    app,
    prompt: route.prompt,
    script: [
      step("plan", "Choose a capability", `${app} fits a single described shot.`, null, 900),
      step("tool", "Write the shot prompt", `Kept your wording and added lens, light and movement for “${short(route.prompt)}”.`, "chat", 1500),
      step("tool", "Generate the shot", spec, app, 10400),
      step("review", "Review the shot", "Watched it back against your request: subject, movement and framing match.", "video-understanding", 1800),
    ],
    reply: "Here's the shot. I checked it against what you asked for before showing it. Open it in the studio to change the framing or extend it, or tell me what to adjust.",
  };
}

function titleFor(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > 48 ? `${clean.slice(0, 46)}…` : clean;
}

function resolveTurn(turn: StoredTurn): AgentMessage {
  const elapsed = Date.now() - turn.startedAt;
  let cursor = 0;
  const steps: AgentStep[] = turn.script.map(({ ms, ...rest }) => {
    const start = cursor;
    cursor += ms;
    const state = elapsed >= cursor ? "done" : elapsed >= start ? "running" : "pending";
    return { ...rest, state };
  });
  const done = elapsed >= cursor;
  return {
    ...turn.message,
    steps,
    state: done ? "done" : "working",
    text: done ? turn.reply : null,
    analysis: done ? turn.analysis : null,
    generation_ids: elapsed >= turn.generateAt ? turn.message.generation_ids : [],
    elapsed_ms: Math.min(elapsed, cursor),
  };
}

function snapshot(stored: StoredConversation): Conversation {
  return {
    id: stored.id,
    title: stored.title,
    updated_at: new Date(stored.updatedAt).toISOString(),
    messages: stored.messages.map((message) => {
      if (message.role === "user") return message;
      const turn = stored.turns.get(message.id);
      return turn ? resolveTurn(turn) : message;
    }),
  };
}

/** The conversation as the language model reads it: what each side said, the agent's turns in the form it answers in. */
function transcript(stored: StoredConversation): RouterTurn[] {
  return stored.messages.flatMap((message): RouterTurn[] => {
    if (message.role === "user") return [{ role: "user", content: message.cast ? `${message.text} (with the character ${message.cast.name})` : message.text }];
    const said = stored.turns.get(message.id)?.said;
    return said ? [{ role: "assistant", content: said }] : [];
  });
}

/** Fills in a turn once it is known what it does. `thoughtBy` is the app whose model decided, when a model did. */
function settle(stored: StoredConversation, turn: StoredTurn, planned: Planned, input: SendMessageInput, firstFrame: string | null, said: string | null, thoughtBy?: string | null): void {
  const elapsed = Date.now() - turn.startedAt;
  const model = thoughtBy ?? input.agent_model ?? null;
  // Planning is done by the language model that ran the agent. A decision a model made took as long as it took.
  const script = planned.script.map((entry, index) => ({
    ...entry,
    ...(entry.kind === "plan" && model ? { app: model } : {}),
    ...(index === 0 && thoughtBy !== undefined ? { ms: Math.max(elapsed, 300) } : {}),
  }));
  const generateIndex = script.findIndex((entry) => entry.kind === "tool" && (planned.kind === "image" ? entry.app === "text-to-image" : /-to-video$/.test(entry.app ?? "")));
  const generateAt = script.slice(0, Math.max(0, generateIndex)).reduce((total, entry) => total + entry.ms, 0);
  turn.message.generation_ids = Array.from({ length: planned.generate }, (_, index) =>
    createStoredGeneration({
      kind: planned.kind,
      app: planned.app,
      ...(firstFrame ? { first_frame: firstFrame } : {}),
      prompt: planned.generate > 1 ? `${planned.prompt} — shot ${index + 1}` : planned.prompt,
      aspect: input.aspect,
      duration_seconds: planned.kind === "image" ? null : input.duration_seconds,
      resolution: planned.kind === "image" ? null : "720p",
    }, Math.max(0, generateAt - elapsed), stored.home).id,
  );
  turn.script = script;
  turn.reply = planned.reply;
  turn.analysis = planned.analysis ?? null;
  turn.generateAt = generateAt;
  turn.said = said;
  stored.updatedAt = Date.now();
}

/** What the language model decided, and which app's model decided it. */
export interface AgentThought {
  route: AgentRoute;
  app: string | null;
}

/** Asks the language model what a message needs, given the conversation so far. */
export type Think = (history: RouterTurn[]) => Promise<AgentThought>;

export interface AgentOptions {
  can: RouteOptions;
  /** The live agent's decision. Without it the mock agent decides from the words. */
  think?: Think;
  /** Keeps the host alive until the decision has landed, where a host stops work once it has answered. */
  background?: (work: Promise<void>) => void;
}

const EVERYTHING: AgentOptions = { can: { image: true, video: true } };

function append(stored: StoredConversation, sent: SendMessageInput, uploads: MediaItem[], agent: AgentOptions): void {
  const now = new Date().toISOString();
  const asked = stored.asked;
  // A shot the mock agent asked about is made with the capability it asked about.
  const input = sent.app === null && asked && /-to-video$/.test(asked.app) ? { ...sent, app: asked.app } : sent;
  const scope = stored.home?.scope ?? null;
  const cast = castFor(input, scope);
  stored.messages.push({ id: id("msg"), role: "user", text: input.text, cast, agent_model: input.agent_model ?? null, created_at: now });
  const message: AgentMessage = { id: id("msg"), role: "agent", state: "working", steps: [], text: null, generation_ids: [], analysis: null, elapsed_ms: 0, created_at: now };
  const turn: StoredTurn = { message, script: [], reply: "", analysis: null, startedAt: Date.now(), generateAt: 0, said: null };
  const history = transcript(stored);
  stored.messages.push(message);
  stored.turns.set(message.id, turn);
  stored.updatedAt = Date.now();
  stored.asked = null;

  const given = fromWhatWasGiven(input, cast, scope, uploads);
  if (given) {
    const picture = [...uploads, ...listStoredMedia({}, scope)].find((item) => item.kind === "image" && input.attachment_ids?.includes(item.id));
    settle(stored, turn, given, input, cast?.image ?? picture?.image ?? null, routeAsText({ action: "reply", text: given.reply }));
    return;
  }

  if (!agent.think) {
    const { route, asks } = routeFromWords(input, asked);
    // Only a request to make something waits for its answer; a video to watch arrives as an attachment.
    stored.asked = asks && (asks.app === EITHER || /^text-to-(video|image)$|^image-to-video$/.test(asks.app)) ? asks : null;
    settle(stored, turn, carryOut(route, input, agent.can), input, null, routeAsText(route));
    return;
  }

  // The model is asked; until it answers, the turn shows the one step that is really happening.
  turn.script = [step("plan", "Read the request", "Working out what this needs.", input.agent_model ?? null, Number.POSITIVE_INFINITY)];
  const work = agent.think(history).then(
    ({ route: chosen, app }) => {
      const route = completeRoute(chosen, input.text, QUESTIONS[EITHER] ?? "");
      settle(stored, turn, carryOut(route, input, agent.can), input, null, routeAsText(route), app);
    },
    () =>
      settle(
        stored,
        turn,
        { ...nothingMade(input), script: [step("plan", "Read the request", "The model that runs the agent didn't answer.", null, 0)], reply: "The model that runs me didn't answer, so I haven't made anything. Send that again in a moment." },
        input,
        null,
        null,
        input.agent_model ?? null,
      ),
  );
  if (agent.background) agent.background(work);
}

/** `uploads` are the files the person attached from their own library, which the instance keeps, not this mock. */
export function createStoredConversation(input: SendMessageInput, home: ConversationHome | null = null, uploads: MediaItem[] = [], agent: AgentOptions = EVERYTHING): Conversation {
  const stored: StoredConversation = {
    id: id("cnv"),
    title: titleFor(input.text),
    updatedAt: Date.now(),
    messages: [],
    turns: new Map(),
    asked: null,
    home,
  };
  conversations.set(stored.id, stored);
  append(stored, input, uploads, agent);
  return snapshot(stored);
}

/** A conversation only exists for the person it belongs to, in the account they made it in. */
function owned(conversationId: string, home: ConversationHome | null): StoredConversation | undefined {
  const stored = conversations.get(conversationId);
  return stored && sameHome(stored.home, home) ? stored : undefined;
}

export function sendStoredMessage(conversationId: string, input: SendMessageInput, home: ConversationHome | null = null, uploads: MediaItem[] = [], agent: AgentOptions = EVERYTHING): Conversation | null {
  const stored = owned(conversationId, home);
  if (!stored) return null;
  append(stored, input, uploads, agent);
  return snapshot(stored);
}

export function readStoredConversation(conversationId: string, home: ConversationHome | null = null): Conversation | null {
  const stored = owned(conversationId, home);
  return stored ? snapshot(stored) : null;
}

export function listStoredConversations(home: ConversationHome | null = null): ConversationSummary[] {
  return [...conversations.values()]
    .filter((stored) => sameHome(stored.home, home))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map(({ id: conversationId, title, updatedAt }) => ({
      id: conversationId,
      title,
      updated_at: new Date(updatedAt).toISOString(),
    }));
}

export function deleteStoredConversation(conversationId: string, home: ConversationHome | null = null): boolean {
  return owned(conversationId, home) ? conversations.delete(conversationId) : false;
}
