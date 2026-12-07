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
  | { action: "image" | "video" | "film"; prompt: string };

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
  film: "film: they want a piece made of several shots, such as a trailer, an advert or a short story. Under it, write a one-paragraph brief.",
};

function actionsFor(can: RouteOptions): AgentAction[] {
  return ["reply", "ask", ...(can.image ? (["image"] as const) : []), ...(can.video ? (["video"] as const) : []), ...(can.video && can.film ? (["film"] as const) : [])];
}

function instructions(can: RouteOptions): string {
  const actions = actionsFor(can);
  const motion = can.film ? "video or film" : "video";
  const cost = can.image && can.video ? ` A video costs far more than a picture, so choose ${motion} only when the person asked for motion. When they describe a scene without saying which they want, choose ask.` : "";
  return [
    "You are the assistant inside a product where people generate, edit and understand video and pictures. Read the conversation and decide what the latest message needs.",
    `Answer with one word on the first line (${actions.join(", ")}), then your text on the lines under it. Write nothing before that word.`,
    ...actions.map((action) => DESCRIPTIONS[action]),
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

/** The messages sent to the model: the instructions, what is remembered about the person, then the end of the conversation. */
export function routingMessages(history: ReadonlyArray<RouterTurn>, can: RouteOptions, memories: ReadonlyArray<string> = []): ChatMessage[] {
  const recent = history.slice(-HISTORY_TURNS);
  // A chat template expects the conversation to open with the person, not the assistant.
  const from = recent.findIndex((turn) => turn.role === "user");
  const system = memories.length > 0 ? `${instructions(can)}\n\n${remembered(memories)}` : instructions(can);
  return [{ role: "system", content: system }, ...recent.slice(Math.max(0, from)).map((turn) => ({ role: turn.role, content: clip(turn.content) }))];
}

/** How a settled turn reads back to the model: in the same form it is asked to answer in. */
export function routeAsText(route: AgentRoute): string {
  return `${route.action}\n${route.action === "reply" || route.action === "ask" ? route.text : route.prompt}`;
}

const FIRST_LINE = /^\W*(?:action\W+)?(reply|ask|image|video|film)\b\W*/i;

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
