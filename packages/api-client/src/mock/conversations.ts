import { completeRoute, routeAsText, type AgentRoute, type RouteOptions, type RouterTurn } from "../agent/route";
import type {
  AgentMessage,
  AgentStep,
  AttachedMedia,
  ChangeOffer,
  Character,
  CharacterCast,
  Conversation,
  ConversationSummary,
  Found,
  Generation,
  GenerationRequest,
  HistoryEntry,
  MediaItem,
  Message,
  Offer,
  Quote,
  SendMessageInput,
  VideoAnalysis,
} from "../types";
import { GenerationRefused, NO_CHAT, NotAvailable } from "../generation/refusals";
import { InputRefused } from "../generation-inputs";
import { castPrompt } from "../characters";
import { readStoredCharacter } from "./characters";
import { listStoredMedia } from "./library";
import { analyseStoredVideo } from "./live";
import type { Owner } from "./shared";
import { createStoredGeneration, readStoredGeneration, restoreStoredGeneration } from "./store";

export interface ScriptedStep extends Omit<AgentStep, "state"> {
  ms: number;
}

/** A generation a turn started, kept with the turn so it can be shown again after the server restarts. */
interface MadeGeneration {
  id: string;
  request: GenerationRequest;
  /** When it left the queue, in milliseconds since 1970. */
  startAt: number;
  /** A real job, which the instance keeps itself. Nothing of it is the mock's to make again. */
  real?: boolean;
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
  /** True while the language model is deciding what the turn does. */
  deciding: boolean;
  made: MadeGeneration[];
}

/** Whose conversation it is: one person's, in their own account or in a workspace they belong to. */
export interface ConversationOwner {
  userId: string;
  /** The workspace it was started in, whose library what it makes goes to. Null in a personal account. */
  workspace: Owner | null;
}

/** A conversation as it is kept: plain data, so it can be written to a database as it is. */
export interface ConversationRecord {
  id: string;
  title: string;
  /** When the last message was sent, in milliseconds since 1970. */
  updatedAt: number;
  owner: ConversationOwner;
  messages: Message[];
  turns: Record<string, StoredTurn>;
  /** What the mock agent last asked, so the answer is read as the rest of that request. */
  asked: Asked | null;
  /** A video the agent has priced and not started, which a yes starts. Absent in conversations kept before it. */
  pending?: GenerationRequest | null;
  /**
   * Where it is shown. Absent: Studio, where most are started. `console` is about the instance and stays there.
   * `both` was started in the console and has only made things, so it is in Studio too.
   */
  place?: "console" | "both";
  /** Whether it ever read anything about the instance, which keeps it in the console for good. */
  lookedUp?: boolean;
}

/** Whether a conversation is shown in one of the two places. */
export const shownIn = (record: Pick<ConversationRecord, "place">, place: "studio" | "console"): boolean => (place === "console" ? record.place !== undefined : record.place !== "console");

/** Where conversations are kept. The instance keeps them in its database; tests and mock-only mode in memory. */
export interface ConversationStore {
  get(id: string): Promise<ConversationRecord | null>;
  /** Writes a conversation whole, new or not. */
  put(record: ConversationRecord): Promise<void>;
  /**
   * Changes a conversation in one step, so a turn the model finishes and a message sent at the same moment
   * never undo each other. Null when there is no such conversation.
   */
  update(id: string, change: (record: ConversationRecord) => void): Promise<ConversationRecord | null>;
  /** One person's conversations in one account that are shown in one place, newest first. Studio when none is named. */
  list(owner: { userId: string; workspaceId: string | null; place?: "studio" | "console" }): Promise<ConversationSummary[]>;
  delete(id: string): Promise<boolean>;
  /** An account is being deleted: every chat of theirs goes, and everyone's in `workspaces`, which go with it. Answers with how many. */
  forget(userId: string, workspaces?: ReadonlyArray<string>): Promise<number>;
  /** Deletes every conversation with no message since `before`, and says how many went. */
  forgetIdle(before: number): Promise<number>;
  /** How many conversations are kept, everyone's. */
  count(): Promise<number>;
}

/** The account a chat is in. Someone's own workspace has their id, so a chat from before there were workspaces is in it. */
const accountOf = (owner: ConversationOwner): string => owner.workspace?.scope ?? owner.userId;
const sameOwner = (a: ConversationOwner, b: ConversationOwner) => a.userId === b.userId && accountOf(a) === accountOf(b);

/** Keeps conversations in this process's memory: tests, mock-only mode, and a process with no database. */
export function memoryConversations(): ConversationStore {
  const kept = new Map<string, ConversationRecord>();
  // Handed out as copies, as a database would, so nothing outside the store changes what it holds.
  const copy = (record: ConversationRecord): ConversationRecord => structuredClone(record);
  return {
    get: async (id) => {
      const record = kept.get(id);
      return record ? copy(record) : null;
    },
    forget: async (userId, workspaces = []) => {
      const going = [...kept.values()].filter(({ owner }) => owner.userId === userId || workspaces.includes(accountOf(owner)));
      for (const { id } of going) kept.delete(id);
      return going.length;
    },
    put: async (record) => void kept.set(record.id, copy(record)),
    update: async (id, change) => {
      const record = kept.get(id);
      if (!record) return null;
      const next = copy(record);
      change(next);
      kept.set(id, next);
      return copy(next);
    },
    list: async ({ userId, workspaceId, place = "studio" }) =>
      [...kept.values()]
        .filter((record) => shownIn(record, place) && record.owner.userId === userId && accountOf(record.owner) === (workspaceId ?? userId))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map(({ id, title, updatedAt }) => ({ id, title, updated_at: new Date(updatedAt).toISOString() })),
    delete: async (id) => kept.delete(id),
    count: async () => kept.size,
    forgetIdle: async (before) => {
      let gone = 0;
      for (const [id, record] of kept) if (record.updatedAt < before && kept.delete(id)) gone += 1;
      return gone;
    },
  };
}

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
/** What moves when nobody said. */
const GENTLE = "a slow push in, with the light and anything loose in the frame moving a little";
const UNDERSTAND = /summari[sz]e|find (every|the|all)|moments|timestamps|what happens|describe this/i;

export function step(kind: AgentStep["kind"], title: string, detail: string, app: string | null, ms: number): ScriptedStep {
  return { id: id("stp"), kind, title, detail, app, ms };
}

/** Said with everything made here: what is shown was really made on the network, and isn't what was asked for (`sampleOf`). */
const ON_SAMPLES = "Connected to the network, this instance makes what you ask for.";
const UNCHECKED = "A sample, so there was nothing to check. On the network, each one is watched back against what you asked for.";

/** Asked when a scene is described with no word on whether it should be a picture or a video. */
const EITHER = "either";
/** Asked when something is to be animated and there is no picture to start from. */
const WHICH_PICTURE = "which-picture";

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
    "What should your camera look like? Describe the look, such as a medium, a palette or an era, and I'll write the restyle for you to take live in Create.",
  [WHICH_PICTURE]: "Which picture? Add it with the plus button, and tell me what should move.",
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
function castFor(input: SendMessageInput, owner: Owner | null): CharacterCast | null {
  const character = input.character_slug ? readStoredCharacter(input.character_slug, owner && { scope: owner.scope, person: owner.person }) : null;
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

/** Said when a video can't start from a picture, with what can be made instead. */
const cannotStartFrom = (from: string, can: RouteOptions): string => `I can't start a video from ${from} here right now, so I haven't made anything.${can.video ? " I can make one from a description instead." : ""}`;

/**
 * What was attached or cast decides the turn before any words are read: a picture is a first frame, a video is
 * something to watch, a character is someone to put on screen. Null when the words have to decide, as they do for a
 * picture where a language model reads them (`thinks`): it may be asked about, not only animated.
 */
function fromWhatWasGiven(input: SendMessageInput, cast: CharacterCast | null, attachments: ReadonlyArray<MediaItem>, can: RouteOptions, thinks: boolean): Planned | null {
  const subject = short(input.text);
  const spec = `${input.duration_seconds}s, ${input.aspect}`;
  const link = /https?:\/\/\S+/.exec(input.text)?.[0];

  // A picture is something to start a shot from, not something to watch.
  const picture = attachments.find((item) => item.kind === "image");
  if (picture && thinks) return null;
  const attached = picture ?? attachments[0];
  // What the network can't do yet is said in words, and nothing is made or made up.
  if ((picture || cast) && !can.animate) {
    const from = picture ? "your picture" : `${cast?.name ?? "a character"}'s portrait`;
    return { ...nothingMade(input), script: [step("plan", "Read the request", "Videos aren't offered here.", null, 900)], reply: cannotStartFrom(from, can) };
  }
  if ((attached || link) && !picture && !can.watch) {
    return { ...nothingMade(input), script: [step("plan", "Read the request", "Nothing here can watch a video yet.", null, 900)], reply: "Nothing on the network can watch a video yet, so I haven't looked at it. I can still make a picture from a description." };
  }
  if (picture) {
    const moves = UNDERSTAND.test(input.text) || input.text === PICTURE_ALONE ? GENTLE : subject;
    return {
      generate: 1,
      kind: "video",
      app: "image-to-video",
      prompt: input.text,
      script: [
        step("plan", "Start from your picture", `“${picture.title}” is the first frame, so the shot opens exactly as the picture looks.`, null, 1000),
        step("tool", "Write the shot prompt", `Described what moves: ${moves}.`, "chat", 1500),
        step("tool", "Generate the shot", spec, "image-to-video", 10400),
        step("review", "Check it against the picture", UNCHECKED, "video-understanding", 1800),
      ],
      reply: `This is a sample clip, where “${picture.title}” in motion would be. ${ON_SAMPLES} You can still open it in Create, or ask for another.`,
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
      reply: `${analysis.summary} Pick a moment to restyle or extend it in Create, or ask me something more specific about it.`,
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
        step("review", `Check it's still ${cast.name}`, UNCHECKED, "video-understanding", 1800),
      ],
      reply: `${shots > 1 ? "These are sample clips" : "This is a sample clip"}, where ${cast.name} would be. ${ON_SAMPLES} You can still open ${shots > 1 ? "them" : "it"} in Create, or tell me what ${cast.name} should do next.`,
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

/** A turn a model decided, carried out. */
interface CarriedOut {
  planned: Planned;
  /** The job it started, when it started one. */
  started?: MadeGeneration;
  /** The turn as the model reads it back, when that isn't the route it chose. */
  said?: AgentRoute;
  /** A video priced and waiting for a yes, and how that is shown where it is more than a sentence. */
  pending?: GenerationRequest;
  offer?: Offer;
}

const inCredits = (count: number): string => (count === 1 ? "1 credit" : `${count} credits`);
const thing = (request: GenerationRequest): string => (request.kind === "image" ? "picture" : "video");
const startLost = (request: GenerationRequest): string => `Something went wrong as I started that ${thing(request)}. Look in your library before asking again, in case it's there.`;
const specOf = (request: GenerationRequest): string => (request.kind === "image" ? request.aspect : `${request.duration_seconds}s, ${request.aspect}`);

/** What a real job is asked for: one picture, or one shot of the length and shape the composer is set to. */
function realRequest(kind: "image" | "video", app: string, prompt: string, input: SendMessageInput): GenerationRequest {
  return kind === "image"
    ? { kind, app, prompt, aspect: input.aspect, duration_seconds: null, resolution: null }
    : { kind, app, prompt, aspect: input.aspect, duration_seconds: input.duration_seconds, resolution: "720p" };
}

/**
 * Carries out a turn that makes a picture or a video as a real job. The turn is done once the job has
 * started, and says what it costs; the tile then follows the job, and a failure shows there. A refusal is
 * said in words.
 */
async function startJob(request: GenerationRequest, input: SendMessageInput, make: (request: GenerationRequest) => Promise<Generation>, price: (credits: number) => string = inCredits): Promise<CarriedOut> {
  const what = thing(request);
  try {
    const generation = await make(request);
    return {
      planned: {
        generate: 1,
        kind: request.kind === "image" ? "image" : "video",
        app: request.app,
        prompt: request.prompt,
        script: [request.first_frame ? step("plan", "Start from the picture", "It is the first frame, so the shot opens exactly as the picture looks.", null, 0) : step("plan", "Choose a capability", request.kind === "image" ? "One model fits a single still." : "One model fits a single described shot.", null, 0), step("tool", `Start the ${what}`, specOf(request), request.app, 0)],
        reply:
          request.kind === "image"
            ? `I've started the picture, for ${price(generation.credits_charged)}. Tell me what to change and I'll make another.`
            : `I've started the video, for ${price(generation.credits_charged)}. It can take a minute or two, and shows here when it's made.`,
      },
      started: { id: generation.id, request, startAt: Date.now(), real: true },
    };
  } catch (cause) {
    const reply = cause instanceof GenerationRefused || cause instanceof NotAvailable || cause instanceof InputRefused ? cause.message : startLost(request);
    return { planned: { ...nothingMade(input), script: [step("plan", "Read the request", `The ${what} wasn't started.`, null, 0)], reply }, said: { action: "reply", text: reply } };
  }
}

/**
 * Prices a video and asks before starting it, for a person who has asked to be asked (docs/generation.md,
 * G14). Nothing is started or charged; the request waits on the conversation for a yes. The console's chat
 * asks before a picture too. `from` is the title of the picture a video starts from.
 */
async function askFirst(request: GenerationRequest, input: SendMessageInput, quote: (request: GenerationRequest) => Promise<Quote>, price: (credits: number) => string = inCredits, from?: string): Promise<CarriedOut> {
  const what = thing(request);
  const words = (reply: string, detail: string): Planned => ({ ...nothingMade(input), script: [step("plan", "Read the request", detail, null, 0)], reply });
  try {
    const quoted = await quote(request);
    if (!quoted.affordable) {
      const reply = `That ${what} costs ${quoted.approximate ? "about " : ""}${price(quoted.credits)} and the balance doesn't cover it, so I haven't started it.`;
      return { planned: words(reply, `The balance doesn't cover a ${what}.`), said: { action: "reply", text: reply } };
    }
    const cost = `${quoted.approximate ? "about " : ""}${price(quoted.credits)}`;
    const kind = request.kind === "image" ? "image" : "video";
    const reply = `${kind === "image" ? "That picture" : `A ${request.duration_seconds}-second video${from ? ` that starts from “${from}”` : ""}`} costs ${cost}. Shall I make it?`;
    return {
      planned: words(reply, kind === "image" ? "I'll ask before spending anything." : "A video costs more than a picture, so I'll ask before spending anything."),
      said: { action: "ask", text: reply },
      pending: request,
      offer: { kind, prompt: request.prompt, spec: specOf(request), price: cost },
    };
  } catch (cause) {
    const reply = cause instanceof NotAvailable ? `${cause.message} I haven't started the ${what}.` : `I couldn't find out what that ${what} costs, so I haven't started it. Ask again in a moment.`;
    return { planned: words(reply, `The ${what} wasn't priced.`), said: { action: "reply", text: reply } };
  }
}

/** A plain yes to "Shall I make it?". Anything with more to say is read by the model, as a new request. */
const YES = /^(yes|yeah|yep|yup|sure|ok|okay|go ahead|go for it|do it|make it|please do|sounds good)\b[\s,.!]*(please|thanks|thank you|go ahead|do it|make it)?[\s.!]*$/i;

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
      reply: `This is a sample picture, where yours would be. ${ON_SAMPLES} You can still open it in Create, or ask me to animate it.`,
    };
  }

  if (route.action === "animate") {
    const reply = can.animate ? (QUESTIONS[WHICH_PICTURE] ?? "") : cannotStartFrom("a picture", can);
    return { ...nothingMade(input), script: [step("plan", "Read the request", can.animate ? "There is no picture to start from yet." : "A video can't start from a picture here.", null, 900)], reply };
  }

  if (!can.video) {
    return { ...nothingMade(input), script: [step("plan", "Read the request", "Videos aren't offered here.", null, 900)], reply: "Videos aren't offered here, so I haven't made one. I can make it as a picture if that would help." };
  }

  if (route.action === "film" && !can.film) {
    return {
      ...nothingMade(input),
      script: [step("plan", "Read the request", "A piece made of several shots isn't offered here.", null, 900)],
      reply: "A piece made of several shots isn't offered here yet, so I haven't made anything. I can make one shot of it if you tell me which moment to show.",
    };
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
        step("review", "Review the shots", UNCHECKED, "video-understanding", 2400),
        step("tool", "Compose the score", "Sparse piano that builds once, cut to the edit length.", "music", 2200),
        step("tool", "Assemble the cut", "Shots in order, score underneath, levels normalised.", "media/ffmpeg-compose", 1800),
      ],
      reply: `These are sample clips, where your three shots would be. ${ON_SAMPLES} You can still open any of them in Create, or ask for a change.`,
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
      step("review", "Review the shot", UNCHECKED, "video-understanding", 1800),
    ],
    reply: `This is a sample clip, where your shot would be. ${ON_SAMPLES} You can still open it in Create, or ask for another.`,
  };
}

function titleFor(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > 48 ? `${clean.slice(0, 46)}…` : clean;
}

/** How long a model may take to decide before the turn is given up: past the job's own time limit and retry. */
const DECIDE_LIMIT_MS = 3 * 60_000;
const CANCELLED_TURN = "You cancelled that before it started, so nothing was made and nothing was charged.";
const NOTHING_CAME = "That didn't work, so there is nothing to show, and nothing was charged. Ask again and I'll have another go.";
const NO_ANSWER = "The model that runs me didn't answer, so I haven't made anything. Send that again in a moment.";

function resolveTurn(turn: StoredTurn): AgentMessage {
  const elapsed = Date.now() - turn.startedAt;
  if (turn.deciding) {
    // A decision that never landed, such as one the server restarted in the middle of, is given up.
    const stuck = elapsed > DECIDE_LIMIT_MS;
    // Each thing it looks up is a step of its own, and the last of them is the one it is on.
    const steps: AgentStep[] = turn.script.map(({ ms: _ms, ...rest }, index) => ({ ...rest, state: stuck || index < turn.script.length - 1 ? "done" : "running" }));
    return { ...turn.message, steps, state: stuck ? "done" : "working", text: stuck ? NO_ANSWER : null, analysis: null, generation_ids: [], elapsed_ms: elapsed };
  }
  let cursor = 0;
  const steps: AgentStep[] = turn.script.map(({ ms, ...rest }) => {
    const start = cursor;
    cursor += ms;
    const state = elapsed >= cursor ? "done" : elapsed >= start ? "running" : "pending";
    return { ...rest, state };
  });
  const done = elapsed >= cursor;
  // A turn whose every job failed doesn't say "here it is" beside tiles that say otherwise.
  const ended = turn.made.map((made) => readStoredGeneration(made.id));
  const nothingCame = ended.length > 0 && ended.every((made) => made?.state === "failed");
  const cancelled = nothingCame && ended.every((made) => made?.failure?.code === "cancelled");
  const { found, offer, change, ...message } = turn.message;
  return {
    ...message,
    ...(done && found ? { found } : {}),
    ...(done && offer ? { offer } : {}),
    ...(done && change ? { change } : {}),
    steps,
    state: done ? "done" : "working",
    text: done ? (cancelled ? CANCELLED_TURN : nothingCame ? NOTHING_CAME : turn.reply) : null,
    analysis: done ? turn.analysis : null,
    generation_ids: elapsed >= turn.generateAt ? turn.message.generation_ids : [],
    elapsed_ms: Math.min(elapsed, cursor),
  };
}

function snapshot(record: ConversationRecord): Conversation {
  return {
    id: record.id,
    title: record.title,
    updated_at: new Date(record.updatedAt).toISOString(),
    messages: record.messages.map((message) => {
      if (message.role === "user") return message;
      const turn = record.turns[message.id];
      if (!turn) return message;
      // What a turn made can be shown again after a restart: it is made again from what was asked for.
      for (const made of turn.made) if (!made.real) restoreStoredGeneration(made.id, made.request, made.startAt, record.owner.workspace, record.owner.userId);
      return resolveTurn(turn);
    }),
  };
}

/** The conversation as the language model reads it: what each side said, the agent's turns in the form it answers in. */
function transcript(record: ConversationRecord): RouterTurn[] {
  return record.messages.flatMap((message): RouterTurn[] => {
    if (message.role === "user") {
      // What was attached comes first, so a long message that is cut short keeps it.
      const attached = (message.attachments ?? []).map(({ kind, title }) => `[Attached a ${kind === "image" ? "picture" : kind}: “${title}”]\n`).join("");
      return [{ role: "user", content: `${attached}${message.text}${message.cast ? ` (with the character ${message.cast.name})` : ""}` }];
    }
    const said = record.turns[message.id]?.said;
    return said ? [{ role: "assistant", content: said }] : [];
  });
}

const asAttached = ({ id, kind, title, aspect, image, video, artwork }: MediaItem): AttachedMedia => ({ id, kind, title, aspect, image, video, artwork });

/** A picture in the conversation a shot could start from: one that was attached, or one made here, by its generation. */
type PictureHere = { attached: AttachedMedia } | { made: string };

/** The pictures in a conversation, newest first. */
function picturesIn(record: ConversationRecord): PictureHere[] {
  return record.messages
    .flatMap((message): PictureHere[] =>
      message.role === "user"
        ? (message.attachments ?? []).filter(({ kind }) => kind === "image").map((attached) => ({ attached })).reverse()
        : (record.turns[message.id]?.made ?? []).filter(({ real, request }) => real && request.kind === "image").map(({ id }) => ({ made: id })),
    )
    .reverse();
}

/** The newest picture that can be started from, or word that the newest is still being made. Null when none is left. */
async function firstOf(pictures: ReadonlyArray<PictureHere>, madePicture: AgentOptions["madePicture"]): Promise<AttachedMedia | "making" | null> {
  for (const picture of pictures) {
    if ("attached" in picture) return picture.attached;
    const made = await madePicture?.(picture.made);
    if (made) return made === "making" ? made : asAttached(made);
  }
  return null;
}

/** Fills in a turn once it is known what it does. `thoughtBy` is the app whose model decided, when a model did. */
function settle(record: ConversationRecord, turn: StoredTurn, planned: Planned, input: SendMessageInput, firstFrame: string | null, said: string | null, thoughtBy?: string | null, started?: MadeGeneration): void {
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
  const delay = Math.max(0, generateAt - elapsed);
  turn.made = started ? [started] : Array.from({ length: planned.generate }, (_, index) => {
    const request: GenerationRequest = {
      kind: planned.kind,
      app: planned.app,
      ...(firstFrame ? { first_frame: firstFrame } : {}),
      prompt: planned.generate > 1 ? `${planned.prompt} — shot ${index + 1}` : planned.prompt,
      aspect: input.aspect,
      duration_seconds: planned.kind === "image" ? null : input.duration_seconds,
      resolution: planned.kind === "image" ? null : "720p",
    };
    return { id: createStoredGeneration(request, delay, record.owner.workspace, undefined, record.owner.userId).id, request, startAt: Date.now() + delay };
  });
  turn.message.generation_ids = turn.made.map((made) => made.id);
  if (record.place === "console" && !record.lookedUp && turn.made.length > 0) record.place = "both";
  turn.script = script;
  turn.reply = planned.reply;
  turn.analysis = planned.analysis ?? null;
  turn.generateAt = generateAt;
  turn.said = said;
  turn.deciding = false;
  record.updatedAt = Date.now();
}

/** What the language model decided, and which app's model decided it. */
export interface AgentThought {
  route: AgentRoute;
  app: string | null;
  /** What can be made, when it was read with the decision. Without it the turn's own `can` holds. */
  can?: RouteOptions;
  /** The apps real jobs go to, when they were chosen with the decision. Without it the turn's own hold. */
  apps?: JobApps;
  /** What was looked up on the way, in the console's chat, and what it found. */
  looked?: ScriptedStep[];
  found?: Found;
  /** A change to the instance, waiting for a press, in the console's chat. */
  change?: ChangeOffer;
  /** Set when it is about the instance and read nothing, so that the conversation stays in the console. */
  stays?: boolean;
}

/** Says on the turn what is being looked up, while the model works. */
export type SayStep = (title: string, detail: string) => Promise<void>;

/** The app a real picture and a real video are made with. Without one, that kind is not made as a real job. */
export interface JobApps {
  image?: string;
  video?: string;
  /** Makes a video that starts from a picture. */
  animate?: string;
}

/** Asks the language model what a message needs, given the conversation so far and whether there is a picture in it. */
export type Think = (history: RouterTurn[], say: SayStep, picture: boolean) => Promise<AgentThought>;

export interface AgentOptions {
  can: RouteOptions;
  /**
   * The character a message casts, on an instance that keeps characters. They are cast in words: their look
   * goes in front of what a model is asked for, and the model decides what to make as for any message.
   * Without this key the cast is the mock's, and starts a shot from their portrait.
   */
  cast?: Character | null;
  /** The live agent's decision. Without it the mock agent decides from the words. */
  think?: Think;
  /** Starts a real job. Without it what is made is the mock's. */
  make?: (request: GenerationRequest) => Promise<Generation>;
  /** The apps real jobs go to. A picture goes to `text-to-image` when none is named. */
  apps?: JobApps;
  /** A picture made in the conversation, once it can be started from. Null for one that failed or was deleted. */
  madePicture?: (generationId: string) => Promise<MediaItem | "making" | null>;
  /** What a real job would cost. With `confirm`, a video is priced and waits for a yes before it starts. */
  quote?: (request: GenerationRequest) => Promise<Quote>;
  confirm?: boolean;
  /** The console's chat: nothing is attached to a message, and a picture waits for a yes as a video does. */
  desk?: boolean;
  /** An amount held in credits, as the instance says it. Credits when nothing is given. */
  price?: (credits: number) => string;
  /** Keeps the host alive until the decision has landed, where a host stops work once it has answered. */
  background?: (work: Promise<void>) => void;
}

/**
 * Adds a message and the agent's turn to a conversation. A turn the words or what was attached decide is
 * settled here; one the model decides is settled when it answers, through `store.update`.
 */
function append(store: ConversationStore, record: ConversationRecord, sent: SendMessageInput, uploads: MediaItem[], agent: AgentOptions): void {
  const now = new Date().toISOString();
  const asked = record.asked;
  const pending = record.pending ?? null;
  // A shot the mock agent asked about is made with the capability it asked about.
  const input = sent.app === null && asked && /-to-video$/.test(asked.app) ? { ...sent, app: asked.app } : sent;
  const scope = record.owner.workspace?.scope ?? null;
  const worded = agent.cast !== undefined;
  const cast = agent.cast !== undefined ? agent.cast && { slug: agent.cast.slug, name: agent.cast.name, image: agent.cast.image } : castFor(input, record.owner.workspace);
  const within = agent.think ? uploads : [...uploads, ...listStoredMedia({}, scope, record.owner.userId)];
  const attachments = agent.desk ? [] : (input.attachment_ids ?? []).flatMap((wanted) => within.find((item) => item.id === wanted) ?? []);
  record.messages.push({ id: id("msg"), role: "user", text: input.text, ...(attachments.length > 0 ? { attachments: attachments.map(asAttached) } : {}), cast, agent_model: input.agent_model ?? null, created_at: now });
  const message: AgentMessage = { id: id("msg"), role: "agent", state: "working", steps: [], text: null, generation_ids: [], analysis: null, elapsed_ms: 0, created_at: now };
  const turn: StoredTurn = { message, script: [], reply: "", analysis: null, startedAt: Date.now(), generateAt: 0, said: null, deciding: false, made: [] };
  const history = transcript(record);
  record.messages.push(message);
  record.turns[message.id] = turn;
  record.updatedAt = Date.now();
  record.asked = null;
  record.pending = null;

  const given = agent.desk ? null : fromWhatWasGiven(input, worded ? null : cast, attachments, agent.can, !!agent.think);
  if (given) {
    const picture = attachments.find((item) => item.kind === "image");
    settle(record, turn, given, input, cast?.image ?? picture?.image ?? null, routeAsText({ action: "reply", text: given.reply }));
    return;
  }

  if (!agent.think) {
    const { route, asks } = routeFromWords(input, asked);
    // Only a request to make something waits for its answer; a video to watch arrives as an attachment.
    record.asked = asks && (asks.app === EITHER || /^text-to-(video|image)$|^image-to-video$/.test(asks.app)) ? asks : null;
    settle(record, turn, carryOut(route, input, agent.can), input, null, routeAsText(route));
    return;
  }

  const finish = (change: (record: ConversationRecord, turn: StoredTurn) => void) =>
    store
      .update(record.id, (latest) => {
        const current = latest.turns[message.id];
        if (current) change(latest, current);
      })
      .then(() => undefined);
  const make = agent.make;

  // A yes to a video the agent priced starts that video. The model isn't asked what a yes means.
  if (pending && make && YES.test(input.text.trim())) {
    turn.deciding = true;
    turn.script = [step("plan", "Read the request", `Starting the ${thing(pending)} you agreed to.`, null, 0)];
    const route: AgentRoute = { action: pending.kind === "image" ? "image" : pending.first_frame ? "animate" : "video", prompt: pending.prompt };
    const work = startJob(pending, input, make, agent.price).then(({ planned, started, said }) => finish((latest, current) => settle(latest, current, planned, input, null, routeAsText(said ?? route), null, started)));
    if (agent.background) agent.background(work);
    return;
  }

  // The model is asked; until it answers, the turn shows the one step that is really happening.
  turn.deciding = true;
  turn.script = [step("plan", "Read the request", "Working out what this needs.", input.agent_model ?? null, 0)];
  const say: SayStep = (title, detail) =>
    finish((_latest, current) => {
      // The line that says it is thinking gives way to the first thing it really does.
      current.script = [...(current.script[0]?.kind === "plan" ? [] : current.script), step("tool", title, detail, null, 0)];
    });
  const pictures = picturesIn(record);
  const here = attachments.find((item) => item.kind === "image");
  // A picture sent with no words says what to make by itself.
  const thought: Promise<AgentThought> = here && input.text === PICTURE_ALONE ? Promise.resolve({ route: { action: "animate", prompt: GENTLE }, app: null }) : agent.think(history, say, pictures.length > 0);
  const work = thought
    .then(async ({ route: chosen, app, can = agent.can, apps = agent.apps, looked, found, change, stays }) => {
      const decided = completeRoute(chosen, input.text, QUESTIONS[EITHER] ?? "");
      // Someone who sends a picture and asks for a video means a video of it, whichever of the two the model chose.
      const route: AgentRoute = here && decided.action === "video" ? { action: "animate", prompt: decided.prompt } : decided;
      const words = (text: string, detail: string) => {
        const carried: CarriedOut = { planned: { ...nothingMade(input), script: [step("plan", "Read the request", detail, null, 0)], reply: text }, said: { action: "reply", text } };
        return { route, app, carried, looked, found, change, stays };
      };
      if (here && route.action === "image") return words(`I can't change a picture in Chat yet, so I haven't made anything.${can.animate ? " I can make a video that starts from it." : ""}`, "A picture can't be made from another one here.");
      if (route.action === "animate" && can.animate && apps?.animate && make) {
        const from = here ?? (await firstOf(pictures, agent.madePicture));
        if (from === "making") return words("That picture is still being made. Ask me again once it shows here.", "The picture isn't ready to start from.");
        if (from) {
          // The shot has the shape of the picture it opens on.
          const request: GenerationRequest = { ...realRequest("video", apps.animate, agent.cast ? castPrompt(agent.cast, route.prompt) : route.prompt, input), aspect: from.aspect, first_frame: from.id };
          const carried = agent.confirm && agent.quote ? await askFirst(request, input, agent.quote, agent.price, from.title) : await startJob(request, input, make, agent.price);
          return { route, app, carried, looked, found, change, stays };
        }
      }
      const jobApp = route.action === "image" ? (can.image ? (apps?.image ?? "text-to-image") : undefined) : route.action === "video" && can.video ? apps?.video : undefined;
      if (!make || !jobApp || (route.action !== "image" && route.action !== "video")) {
        const planned = carryOut(route, input, can);
        // Something asked for and not made reads back as what was said about it, not as a thing made.
        const refused = planned.generate === 0 && route.action !== "reply" && route.action !== "ask";
        const carried: CarriedOut = { planned, ...(refused ? { said: { action: "reply", text: planned.reply } } : {}) };
        return { route, app, carried, looked, found, change, stays };
      }
      const request = realRequest(route.action, jobApp, agent.cast ? castPrompt(agent.cast, route.prompt) : route.prompt, input);
      // Started before the conversation is changed, which happens in one step and may be tried again.
      const carried = (request.kind === "video" || agent.desk) && agent.confirm && agent.quote ? await askFirst(request, input, agent.quote, agent.price) : await startJob(request, input, make, agent.price);
      return { route, app, carried, looked, found, change, stays };
    })
    .then(
      ({ route, app, carried, looked, found, change, stays }) =>
        finish((latest, current) => {
          if (agent.desk && change) current.message.change = change;
          if (found) current.message.found = found;
          if (agent.desk && carried.offer) current.message.offer = carried.offer;
          // What was read is what the turn did, so it takes the place of the line about thinking.
          if (looked?.length || stays) {
            latest.place = "console";
            latest.lookedUp = true;
          }
          settle(latest, current, looked?.length ? { ...carried.planned, script: looked } : carried.planned, input, null, routeAsText(carried.said ?? route), app, carried.started);
          if (carried.pending) latest.pending = carried.pending;
        }),
      (cause: unknown) =>
        finish((latest, current) => {
          const said = cause instanceof NotAvailable || cause instanceof GenerationRefused ? { detail: cause.message === NO_CHAT ? "No model is available to run the agent." : "No model was asked.", reply: cause.message } : { detail: "The model that runs the agent didn't answer.", reply: NO_ANSWER };
          settle(latest, current, { ...nothingMade(input), script: [step("plan", "Read the request", said.detail, null, 0)], reply: said.reply }, input, null, null, input.agent_model ?? null);
        }),
    );
  if (agent.background) agent.background(work);
}

/** A conversation a device kept, brought back so the agent can carry on from it. */
function fromHistory(conversationId: string, owner: ConversationOwner, history: ReadonlyArray<HistoryEntry>, uploads: ReadonlyArray<MediaItem>): ConversationRecord {
  const record: ConversationRecord = { id: conversationId, title: titleFor(history.find((entry) => entry.role === "user")?.text ?? "Conversation"), updatedAt: Date.now(), owner, messages: [], turns: {}, asked: null };
  for (const entry of history) {
    if (entry.role === "user") {
      const attachments = uploads.filter((item) => entry.attachment_ids?.includes(item.id)).map(asAttached);
      record.messages.push({ id: entry.id, role: "user", text: entry.text, ...(attachments.length > 0 ? { attachments } : {}), cast: null, agent_model: null, created_at: entry.created_at });
      continue;
    }
    const message: AgentMessage = { id: entry.id, role: "agent", state: "done", steps: [], text: entry.text, generation_ids: [], analysis: null, elapsed_ms: 0, created_at: entry.created_at };
    record.messages.push(message);
    record.turns[entry.id] = { message, script: [], reply: entry.text, analysis: null, startedAt: 0, generateAt: 0, said: routeAsText({ action: "reply", text: entry.text }), deciding: false, made: [] };
  }
  return record;
}

/** The conversations of one person in one account, and how long they are kept. */
export interface ConversationScope {
  store: ConversationStore;
  owner: ConversationOwner;
  /** How long a conversation is kept after its last message, or null to keep it until it is deleted. */
  keepForMs: number | null;
  /** Which chats these are: Studio's, or the console's. */
  place?: "studio" | "console";
}

/** Forgets what has been idle past the keeping window. Cheap enough to do on every read. */
async function tidy({ store, keepForMs }: ConversationScope): Promise<void> {
  if (keepForMs !== null) await store.forgetIdle(Date.now() - keepForMs);
}

/** A conversation only exists for the person it belongs to, in the account they made it in. */
async function owned(scope: ConversationScope, conversationId: string): Promise<ConversationRecord | null> {
  await tidy(scope);
  const record = await scope.store.get(conversationId);
  // In the account as it is named now, so what an older chat made is found there too.
  return record && sameOwner(record.owner, scope.owner) && shownIn(record, scope.place ?? "studio") ? { ...record, owner: scope.owner } : null;
}

/** `uploads` are the files the person attached, now or to a message in the history sent with this one, from their own library, which the instance keeps, not this mock. */
export async function createStoredConversation(scope: ConversationScope, input: SendMessageInput, uploads: MediaItem[] = [], agent: AgentOptions = { can: { image: true, video: true, film: true, animate: true, watch: true } }): Promise<Conversation> {
  const record: ConversationRecord = { id: id("cnv"), title: titleFor(input.text), updatedAt: Date.now(), owner: scope.owner, messages: [], turns: {}, asked: null, ...(scope.place === "console" ? { place: "console" as const } : {}) };
  // What the device remembers is for the model alone, so it never reaches the record.
  const { history: _history, memories: _memories, ...message } = input;
  append(scope.store, record, message, uploads, agent);
  await scope.store.put(record);
  return snapshot(record);
}

/**
 * Sends a message. A conversation this instance no longer has (it keeps them only for a while) is brought back
 * from the history the device sent with the message; one that belongs to someone else never is.
 */
export async function sendStoredMessage(scope: ConversationScope, conversationId: string, input: SendMessageInput, uploads: MediaItem[] = [], agent: AgentOptions = { can: { image: true, video: true, film: true, animate: true, watch: true } }): Promise<Conversation | null> {
  const { history, memories: _memories, ...message } = input;
  let record = await owned(scope, conversationId);
  if (!record) {
    if (!history?.length || (await scope.store.get(conversationId))) return null;
    record = fromHistory(conversationId, scope.owner, history, uploads);
    await scope.store.put(record);
  }
  // Appended inside the store's own step, so a turn the model is finishing at the same moment is kept.
  let appended: ConversationRecord | null = null;
  await scope.store.update(conversationId, (latest) => {
    latest.owner = scope.owner;
    append(scope.store, latest, message, uploads, agent);
    appended = latest;
  });
  return appended ? snapshot(appended) : null;
}

export async function readStoredConversation(scope: ConversationScope, conversationId: string): Promise<Conversation | null> {
  const record = await owned(scope, conversationId);
  return record ? snapshot(record) : null;
}

export async function listStoredConversations(scope: ConversationScope): Promise<ConversationSummary[]> {
  await tidy(scope);
  return scope.store.list({ userId: scope.owner.userId, workspaceId: scope.owner.workspace?.scope ?? null, place: scope.place ?? "studio" });
}

/** How long a change waits for a press. What was right yesterday may not be now. */
export const CHANGE_WAITS_MS = 24 * 60 * 60_000;

/** The change a message offers, as it is kept: one that waits is only still open on the newest message, and for a day. */
const openChange = (record: ConversationRecord, messageId: string, now: number): boolean => {
  const message = record.turns[messageId]?.message;
  return message?.change?.state === "waiting" && record.messages.at(-1)?.id === messageId && now - Date.parse(message.created_at) < CHANGE_WAITS_MS;
};

/**
 * Moves a change on, in one step, so that two presses at once make it once. A waiting one can be answered; one marked
 * as made can only go back to waiting, or be found to be gone, by whoever tried to make it. Null when it wasn't there to be moved.
 */
export async function settleStoredChange(scope: ConversationScope, conversationId: string, messageId: string, to: ChangeOffer["state"]): Promise<ChangeOffer | null> {
  if (!(await owned(scope, conversationId))) return null;
  let moved: ChangeOffer | null = null;
  await scope.store.update(conversationId, (record) => {
    moved = null;
    const turn = record.turns[messageId];
    const change = turn?.message.change;
    if (!turn || !change) return;
    const failed = (to === "waiting" || to === "gone") && change.state === "made";
    const unsent = to === "waiting" && change.state === "sent";
    if (!failed && !unsent && !openChange(record, messageId, Date.now())) return;
    change.state = to;
    // The model reads what became of it, so it never says that something waits when it is done.
    const became = { waiting: `Offered to ${change.asks}. It hasn't been answered.`, made: `They said yes, and the console ${change.did}.`, declined: `They decided not to ${change.asks}.`, sent: `Asked the team to ${change.asks}.`, gone: `Nothing was changed: there was nothing left to ${change.asks}.` };
    turn.said = `reply\n${became[to]}`;
    moved = { ...change };
  });
  return moved;
}

export async function deleteStoredConversation(scope: ConversationScope, conversationId: string): Promise<boolean> {
  return (await owned(scope, conversationId)) ? scope.store.delete(conversationId) : false;
}
