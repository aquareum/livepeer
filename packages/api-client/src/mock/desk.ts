import type { DeskFinding, DeskLookup, DeskRoute } from "../agent/desk";

const MAKE = /\b(make|create|generate|draw|film|shoot|animate)\b/i;
const VIDEO = /\b(video|clip|film|shot|footage|animat\w*)\b/i;
const PICTURE = /\b(image|picture|photo|poster|illustration|drawing|logo|portrait)\b/i;
const CHANGE = /\b(switch (on|off)|turn (on|off)|suspend|add \$|refund|invite|remove|restart|update|change|cancel|send|transfer|withdraw|delete)\b/i;
/** "Make a video of a sailboat" is about the sailboat. */
const ABOUT = /^\s*(please\s+)?(make|create|generate|draw|film|shoot|animate)\s+(me\s+)?(an?\s+)?(short\s+)?(video|clip|film|shot|image|picture|photo|poster|illustration|drawing|logo|portrait)\s+(of|with|showing)\s+/i;

/** The same choice a model makes for the console's chat, from the words alone: for tests, CI and mock-only mode. */
export function deskFromWords(words: string, lookups: ReadonlyArray<DeskLookup>, found: DeskFinding | null): DeskRoute {
  if (found) return { action: "reply", text: found.said };
  if (MAKE.test(words) && (VIDEO.test(words) || PICTURE.test(words))) {
    const subject = words.replace(ABOUT, "").trim();
    const prompt = subject.charAt(0).toUpperCase() + subject.slice(1);
    return { action: VIDEO.test(words) ? "video" : "image", prompt };
  }
  if (CHANGE.test(words)) return { action: "reply", text: "I can’t change that from here. I can switch models on or off, set a markup, add to someone’s budget, suspend someone, or cancel a waiting job." };
  const lookup = lookups.find(({ asked }) => asked.test(words));
  if (lookup) return { action: "look", name: lookup.name, words };
  return { action: "reply", text: "Ask me about jobs, spending, funding, models or GPU operators, and I’ll look. I can make a video or a picture too, or change something: “Switch off Text to video”." };
}
