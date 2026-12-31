/**
 * What the agent decides a message needs. The language model that runs the agent makes the decision; the mock
 * agent makes the same one from the words alone. Either way the rest of the turn is carried out from the route.
 */
export type AgentRoute =
  /** Talk: an answer in words, nothing made. */
  | { action: "reply"; text: string }
  /** Something is wanted but not enough is known to start, so a question goes back and nothing is spent. */
  | { action: "ask"; text: string }
  /** A still picture, one moving shot, or a piece made of several shots, from the prompt given. */
  | { action: "image" | "video" | "film"; prompt: string }
  /** One moving shot that opens on a picture already in the conversation. The prompt says what moves. */
  | { action: "animate"; prompt: string };

export type AgentAction = AgentRoute["action"];

/** What this instance can make, so the agent is never offered a choice it can't carry out. */
export interface RouteOptions {
  image: boolean;
  video: boolean;
  /** Whether a piece made of several shots can be made. On the network one shot is made at a time. */
  film: boolean;
  /** Whether a shot can start from a picture, such as a character's portrait. */
  animate: boolean;
  /** Whether a video can be watched and described. Nothing on the network does that yet. */
  watch: boolean;
}

/** One line of the conversation as the model reads it. */
export interface RouterTurn {
  role: "user" | "assistant";
  content: string;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** The most the model is shown of the conversation, and of any one message in it. */
const HISTORY_TURNS = 8;
const TURN_CHARS = 600;
/** Room for an answer in words. Small enough to leave the conversation its share of a 4,096-token context. */
export const ROUTE_MAX_TOKENS = 600;

const DESCRIPTIONS: Record<AgentAction, string> = {
  reply: "reply: the person is talking, asking a question or wants advice. Under it, write your answer to them.",
  ask: "ask: they want something made but haven't said what it should show, or it isn't clear whether they want a picture or a video. Under it, write one short question.",
  image: "image: they want a still picture and have said what it shows. Under it, write the prompt for the picture: the subject as they described it, with light, lens and composition added.",
  video: "video: they want one moving shot and have said what it shows. Under it, write the prompt for the shot: the subject as they described it, with movement, lens and light added.",
  animate: "animate: they want the picture in this conversation to move, or a video of who or what is in it. The video opens on that picture. Under it, write what moves and how the camera moves, in their words. Don't describe how the picture looks, because you can't see it.",
  film: "film: they want a piece made of several shots, such as a trailer, an advert or a short story. Under it, write a one-paragraph brief.",
};

function actionsFor(can: RouteOptions, picture: boolean): AgentAction[] {
  return ["reply", "ask", ...(can.image ? (["image"] as const) : []), ...(can.video ? (["video"] as const) : []), ...(can.animate && picture ? (["animate"] as const) : []), ...(can.video && can.film ? (["film"] as const) : [])];
}

/** What the model has to know of pictures, which it is never shown. */
function aboutPictures(can: RouteOptions, picture: boolean): string[] {
  if (picture) {
    return [
      can.animate
        ? "There is a picture in this conversation. You can't see it, but a video can start from it, so never say that you can't animate it. When they want a video of what it shows, choose animate, not video."
        : "There is a picture in this conversation. You can't see it, and a video can't start from a picture here right now. Say so if that is what they want.",
    ];
  }
  return can.animate ? ["A video can start from a picture. When they want one of theirs animated, such as a logo or a photo, choose ask, and ask them to attach it with the plus button."] : [];
}

function instructions(can: RouteOptions, picture: boolean): string {
  const actions = actionsFor(can, picture);
  const motion = can.film ? "video or film" : "video";
  const cost = can.image && can.video ? ` A video costs far more than a picture, so choose ${motion} only when the person asked for motion. When they describe a scene without saying which they want, choose ask.` : "";
  return [
    "You are the assistant inside a product where people generate, edit and understand video and pictures. Read the conversation and decide what the latest message needs.",
    `Answer with one word on the first line (${actions.join(", ")}), then your text on the lines under it. Write nothing before that word.`,
    ...actions.map((action) => DESCRIPTIONS[action]),
    ...aboutPictures(can, picture),
    `Never make anything the person didn't ask for.${cost} Write in plain sentences, with no markdown.`,
  ].join("\n\n");
}

function clip(text: string): string {
  const clean = text.trim();
  return clean.length > TURN_CHARS ? `${clean.slice(0, TURN_CHARS - 1)}…` : clean;
}

/**
 * What the person's device remembers that fits this message, as the model is told it. Their own words from
 * earlier conversations, there to be used and not to be recited.
 */
function remembered(memories: ReadonlyArray<string>): string {
  return [
    "From earlier conversations, this is what is known about the person. Use it only where it helps with what they are asking now, and don't mention it unless they ask what you remember.",
    ...memories.map((memory) => `- ${memory}`),
  ].join("\n");
}

/**
 * The messages sent to the model: the instructions, what is remembered about the person, then the end of the
 * conversation. `picture` is whether there is a picture in it that a shot could start from.
 */
export function routingMessages(history: ReadonlyArray<RouterTurn>, can: RouteOptions, memories: ReadonlyArray<string> = [], picture = false): ChatMessage[] {
  const recent = history.slice(-HISTORY_TURNS);
  // A chat template expects the conversation to open with the person, not the assistant.
  const from = recent.findIndex((turn) => turn.role === "user");
  const system = memories.length > 0 ? `${instructions(can, picture)}\n\n${remembered(memories)}` : instructions(can, picture);
  return [{ role: "system", content: system }, ...recent.slice(Math.max(0, from)).map((turn) => ({ role: turn.role, content: clip(turn.content) }))];
}

/** How a settled turn reads back to the model: in the same form it is asked to answer in. */
export function routeAsText(route: AgentRoute): string {
  return `${route.action}\n${route.action === "reply" || route.action === "ask" ? route.text : route.prompt}`;
}

const FIRST_LINE = /^\W*(?:action\W+)?(reply|ask|image|video|animate|film)\b\W*/i;

/**
 * Reads the model's answer. A model that ignores the form and simply answers has still written something to
 * say, so anything unreadable becomes a reply: a misread never makes anything. A choice with nothing under it
 * comes back with empty text or an empty prompt, which `completeRoute` fills in. An answer with nothing to
 * say at all, empty or a bare "reply", is `null`.
 */
export function parseRoute(answer: string): AgentRoute | null {
  // Some models think aloud first, in a block of their own.
  const text = answer.replace(/<think>[\s\S]*?(<\/think>|$)/gi, "").replace(/^```\w*\n?|```$/g, "").trim();
  if (!text) return null;
  const match = FIRST_LINE.exec(text);
  const action = match?.[1]?.toLowerCase() as AgentAction | undefined;
  const body = match ? text.slice(match[0].length).trim() : text;
  if (!action) return { action: "reply", text };
  if (action === "reply") return body ? { action, text: body } : null;
  // A choice this instance can't carry out is refused where the route is carried out, in words for the person.
  return action === "ask" ? { action, text: body } : { action, prompt: body };
}

/**
 * Fills in what a model left out after its choice: a question it chose to ask without writing one is the one
 * to ask when it isn't clear what to make, and something to make without a prompt is made from the person's
 * own words.
 */
export function completeRoute(route: AgentRoute, words: string, question: string): AgentRoute {
  if (route.action === "reply") return route;
  if (route.action === "ask") return route.text ? route : { action: "ask", text: question };
  return route.prompt ? route : { action: route.action, prompt: words };
}
