import "server-only";

import { CONSOLE_CHAT_ACCOUNT, PROPOSALS, RESTARTS, SERVER_PROGRAMS, takesAmount, underWayWords, type AgentProposalChange, type DeskChange, type OperatorClient, type RestartableProgram } from "@livepeer/api-client";
import { byModel, modelName, modelWords } from "@livepeer/api-client/makes";
import { capabilityOf, isSessionApp } from "@livepeer/config/session-apps";
import { networkPrice } from "@livepeer/console/format";

import { actorNames } from "../operator/names";
import { namesOf } from "../operator/users";
import { capabilityLabels } from "../public-api/labels";
import { CREDIT_MAX_USD, proposed } from "../team-agents/proposals";
import { FindingRefused } from "../team-agents/refused";
import { plain } from "./plain";

/** The most jobs the engine lists. */
const WINDOW = 500;
/** How many names a question offers to choose from. */
const OFFERED = 4;

/** Something a change can be made to, and everything it goes by. */
interface Candidate {
  id: string;
  name: string;
  also: ReadonlyArray<string | null | undefined>;
  /** What tells it from another of the same name: what a model does, and what it costs in each size. */
  kind?: string;
  prices?: ReadonlyArray<string>;
}

/** What says which change it is and how much, and never whose or which. */
const COMMAND = /\b(?:switch(?:ed)?|turn(?:ed)?|shut|back|on|off|disable|re-?enable|enable|suspend|resume|unsuspend|unpause|reinstate|add|give|top|up|credits?|send|budget|balance|money|account|set|change|raise|lower|increase|reduce|make|put|update|mark-?\s?up|cancel|stop|kill|jobs?|models?|waiting|queued|oldest|newest|latest|first|last|dollars?|bucks|usd|please|now|today|again|to|the|for|from|by|of|with|an?|and|her|his|their|its?|them|him|this|that|user|person|customer|called|named|more|some|one)\b/gi;
const spaced = (text: string): string => ` ${text.toLowerCase().replace(/[’']s\b/g, " ").replace(/[^\p{L}\p{N}.]+/gu, " ").replace(/\.(?=\s|$)/g, "").trim()} `;

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
/** As the Models page says it: one price, or the cheapest and the dearest of its sizes. */
const priceRange = (prices: ReadonlyArray<string> = []): string => (prices.length > 1 ? `${prices[0]}–${prices.at(-1)}` : (prices[0] ?? ""));

type Match = { one: Candidate } | { several: Candidate[] } | { none: string };

/**
 * The one thing the person's words name. A whole name in them wins, the longest first, so "Text to video fast" isn't
 * taken for "Text to video". Failing that, whatever every word left over is part of. It never picks between two.
 */
export function matched(words: string, candidates: ReadonlyArray<Candidate>): Match {
  const said = spaced(words);
  const longest = (text: string) => {
    const found = candidates.flatMap((candidate) => {
      const lengths = [candidate.name, candidate.id, ...candidate.also].flatMap((name) => (name && name.trim() && text.includes(spaced(name)) ? [spaced(name).length] : []));
      return lengths.length > 0 ? [{ candidate, length: Math.max(...lengths) }] : [];
    });
    const most = Math.max(0, ...found.map(({ length }) => length));
    return found.filter(({ length }) => length === most).map(({ candidate }) => candidate);
  };
  const whole = longest(said);
  if (whole.length > 1) return { several: whole };
  if (whole[0]) {
    // A second one named beside it is asked about: one change is made at a time.
    const names = [whole[0].name, whole[0].id, ...whole[0].also].flatMap((name) => (name?.trim() ? [spaced(name)] : [])).sort((a, b) => b.length - a.length);
    const rest = names.reduce((text, name) => text.replaceAll(name, "  "), said);
    const others = longest(rest);
    return others.length > 0 ? { several: [whole[0], ...others] } : { one: whole[0] };
  }
  const left = spaced(words.replace(/\$\s?[\d.,]+|\b\d[\d.,]*%?/g, " ").replace(COMMAND, " ")).trim();
  if (!left) return { none: "" };
  const parts = left.split(" ");
  const some = candidates.filter((candidate) => {
    const names = [candidate.name, ...candidate.also].flatMap((name) => (name ? [spaced(name)] : []));
    return names.some((name) => parts.every((part) => name.includes(` ${part}`)));
  });
  return some.length === 1 && some[0] ? { one: some[0] } : some.length > 1 ? { several: some } : { none: left };
}

/** The same, and for "switch it back on", which names nothing, whatever was named just before. */
const named = (words: string, before: string, candidates: ReadonlyArray<Candidate>): Match => {
  const match = matched(words, candidates);
  if (!("none" in match) || match.none) return match;
  const earlier = matched(before, candidates);
  return "none" in earlier ? match : earlier;
};

/** Of several that go by what was said, those that are also of the kind, or at the price, that was said with it. */
function narrowed(words: string, several: Candidate[]): Candidate[] {
  const said = spaced(words);
  const kind = several.filter((each) => each.kind && said.includes(spaced(each.kind)));
  const left = kind.length > 0 ? kind : several;
  const usd = dollarsIn(words);
  const priced = typeof usd === "number" ? left.filter(({ prices }) => prices?.some((price) => Number(price.replace(/[^\d.]/g, "")) === usd)) : [];
  return priced.length > 0 ? priced : left;
}

const number = (text: string | undefined): number | null => {
  const value = Number((text ?? "").replace(/,(?=\d{3}\b)/g, ""));
  return text && Number.isFinite(value) ? value : null;
};

/** How many dollars were said. Credits are what people see and not what is given, so they are asked about. */
export function dollarsIn(words: string): number | "credits" | null {
  if (/-\s?\$?\s?\d/.test(words)) return null;
  const said = number(/\$\s?([\d,]*\.?\d+)/.exec(words)?.[1] ?? /\b([\d,]*\.?\d+)\s*(?:usd|dollars?|bucks)\b/i.exec(words)?.[1]);
  return said ?? (/\d\s*credits?\b/i.test(words) ? "credits" : null);
}

/** What a cost is multiplied by: "1.4", or "40%" on top of it. Only one the words end on, since a model's name can hold a number. */
export function markupIn(words: string): number | null {
  const percent = number(/(\d+(?:\.\d+)?)\s*(?:%|percent\b)/i.exec(words)?.[1]);
  if (percent !== null) return Math.round(100 + percent) / 100;
  return number(/(?:^|\s)(\d+(?:\.\d+)?)x?\s*[.!]?$/i.exec(words.trim())?.[1]);
}

/** The words without a number at the end that is part of the model's name, so "the markup on Wan 2.2" isn't a markup of 2.2. After "to" it is one. */
const withoutNamed = (words: string, { id, name, also }: Candidate): string => {
  const parts = new Set([name, id, ...also].flatMap((each) => (each ? spaced(each).trim().split(" ") : [])));
  return words.replace(/(\S+)\s+(\d+(?:\.\d+)?)\s*[.!?]?\s*$/, (all, before: string, last: string) => (parts.has(last) && !/^(?:to|at|=)$/i.test(before) ? before : all));
};

const money = (amount: number): string => `$${amount.toFixed(2)}`;

const ALREADY: Readonly<Record<AgentProposalChange, (name: string) => string>> = {
  switch_model_off: (name) => `${name} is off already.`,
  switch_model_on: (name) => `${name} is on already.`,
  set_markup: (name) => `That is the markup on ${name} already.`,
  suspend_account: (name) => `${name} is suspended already.`,
  resume_account: (name) => `${name} isn’t suspended.`,
  add_credit: (name) => `There is nothing to add to ${name}.`,
  cancel_job: () => "That job isn’t waiting any more.",
  restart_program: (name) => `I can’t restart ${name} from here.`,
};

/**
 * Finds what a change asked for in the console's chat is to be made to, and puts it in words to be pressed on
 * (`docs/console-chat.md`, section 6). `client` holds the reader token and no other, so nothing here changes anything.
 */
export async function offerChange(client: OperatorClient, change: AgentProposalChange, words: string, before = ""): Promise<DeskChange> {
  if (change === "restart_program") return offerRestart(client, words, before);
  const { target, asks, did, effect } = PROPOSALS[change];
  const amountFor = (about: Candidate) => (change === "add_credit" ? dollarsIn(words) : change === "set_markup" ? markupIn(withoutNamed(words, about)) : null);
  const first = target === "job" ? await waiting(client, words) : named(words, before, target === "model" ? await models(client) : await accounts(client));
  const closer = "several" in first && target === "model" ? narrowed(words, first.several) : null;
  const found = closer?.[0] ? (closer.length === 1 ? { one: closer[0] } : { several: closer }) : first;
  if ("ask" in found || "said" in found) return found;
  if ("none" in found) return found.none ? { missing: `I can’t find ${target === "model" ? "a model" : "anyone"} called “${found.none.slice(0, 60)}”. ${target === "model" ? "Which one" : "Who"} do you mean?` } : { ask: target === "model" ? "Which model?" : "Who is it for?" };
  if ("several" in found) {
    const names = [...new Set(found.several.map(({ name }) => name))];
    if (names.length === 1) return { said: `More than one ${target === "model" ? "model is" : "person is"} called ${names[0]}, so I can’t tell which you mean. Change it on the ${target === "model" ? "Models" : "Customers"} page.` };
    if (names.length > OFFERED) return { ask: `${names.length} match that. Which one? Say more of the name.` };
    // Each is pressed to ask for the change again, by the whole of its name.
    const says = (about: Candidate) => {
      const amount = amountFor(about);
      if (!takesAmount(change) || typeof amount === "number") return capital(asks(about.name, typeof amount === "number" ? amount : 0));
      return change === "set_markup" ? `Set the markup on ${about.name}` : about.name;
    };
    const rows = found.several.filter(({ name }, at) => found.several.findIndex((other) => other.name === name) === at).map((about) => ({ label: about.name, note: null, value: priceRange(about.prices), ...(target === "model" ? { app: about.id } : {}), says: says(about) }));
    return { ask: "Which one? I change one at a time.", rows };
  }

  const { id, name } = found.one;
  const amount = amountFor(found.one);
  if (amount === "credits") return { ask: `How much is that in dollars? I add to ${name}’s budget in dollars.` };
  if (takesAmount(change) && amount === null) return { ask: change === "add_credit" ? `How many dollars should I add to ${name}?` : `What should the markup on ${name} be? 1.4 adds 40% to what it costs you.` };
  if (change === "add_credit" && ((amount ?? 0) < 0.01 || (amount ?? 0) > CREDIT_MAX_USD)) return { said: `I can add from ${money(0.01)} to ${money(CREDIT_MAX_USD)} at a time.` };
  // Someone who types 40 most likely means 40%, and 40 times the cost is a costly slip.
  if (change === "set_markup" && (amount ?? 0) > 10) return { ask: `Is that ${amount}% on top of what it costs you? Say “${amount}%”, or a number up to 10, such as 1.4.` };
  if (change === "set_markup" && (amount ?? 0) < 1) return { said: "A markup is 1 or more. At 1, people pay what it costs you." };

  try {
    const checked = await proposed(client, { change, target: id, amount });
    const means = change === "set_markup" ? await priced(client, id, checked.amount ?? 1) : effect;
    return { change: { ...checked, asks: asks(name, checked.amount ?? 0), did: did(name, checked.amount ?? 0), effect: means, state: "waiting" } };
  } catch (cause) {
    if (!(cause instanceof FindingRefused)) throw cause;
    // Its words are for an agent. The one refusal left that isn't about what is so already is that they are on the team.
    if (cause.code === "nothing_to_change") return { said: ALREADY[change](name) };
    return { said: target === "account" ? `${name} is on your team, so I can’t do that. What people on the team can do is on the Team page.` : `I couldn’t check ${name}, so I haven’t offered to change it.` };
  }
}

/** Which program was meant. The console's name isn't among those that can be restarted, so it is told apart here. */
function programIn(words: string): RestartableProgram | "console" | "outside" | null {
  if (/\b(?:discovery|list)\b/i.test(words)) return "discovery";
  if (/\bengine\b/i.test(words)) return "engine";
  if (/\b(?:wallet|payments?|signer|clearinghouse|database|sign-?\s?in|keycloak|storage|files?|operators?|gpus?|everything|all)\b/i.test(words)) return "outside";
  if (/\b(?:console|studio|app|site|website|yourself|chat)\b/i.test(words)) return "console";
  return null;
}

/** Offers to start one of the instance's own programs again: the engine only while a restart would lose nobody's video. */
async function offerRestart(client: OperatorClient, words: string, before: string): Promise<DeskChange> {
  if (/\bjobs?\b/i.test(words)) return { said: "I can’t restart a job. Whoever asked for it can ask again." };
  const { data: can } = await client.listRestartable();
  const [first] = can;
  if (!first) return { said: "I can’t restart anything here yet. It comes with the next update of the engine. Until then, restart it where it’s hosted." };
  // "Restart it" is about what was just talked of. "The server" could be any of them.
  const program = programIn(words) ?? (/\b(?:it|that)\b/i.test(words) ? programIn(before) : null);
  if (program === "console") return { said: "I can’t restart the console, because I’d go down with it. Restart it where it’s hosted." };
  if (program === "outside") return { said: `I can only restart ${new Intl.ListFormat("en", { type: "disjunction" }).format(can.map((each) => SERVER_PROGRAMS[each].said))}. Restart anything else where it’s hosted.` };
  if (!program) return { ask: "Which one?", rows: can.map((each) => ({ label: SERVER_PROGRAMS[each].label, note: null, value: "", says: `Restart ${SERVER_PROGRAMS[each].said}` })) };
  const { said } = SERVER_PROGRAMS[program];
  if (!can.includes(program)) return { said: ALREADY.restart_program(said) };
  const making = program === "engine" ? (await client.countUnderWay()).data.all : 0;
  if (making > 0) return { said: underWayWords(making) };
  const { asks, did } = PROPOSALS.restart_program;
  return { change: { change: "restart_program", target: program, amount: null, asks: asks(said, 0), did: did(said, 0), effect: `${program === "engine" ? "No videos are being made right now. " : ""}${RESTARTS[program]}`, state: "waiting" } };
}

const priced = async (client: OperatorClient, app: string, markup: number): Promise<string> => {
  const now = (await client.getCapabilitySetting(app)).data.markup;
  return `People pay ${money(markup)} for every ${money(1)} it costs you.${now === null ? "" : ` It’s ${money(now)} now.`}`;
};

/** Every model on the network, offered here or not. One sold in several sizes is one model, and is switched as one. */
async function models(client: OperatorClient): Promise<Candidate[]> {
  const [{ data: offerings }, labels] = await Promise.all([client.listOfferings(), capabilityLabels().catch(() => [])]);
  const found = new Map<string, Candidate>();
  for (const { model: id, items } of byModel(offerings, (offering) => offering)) {
    const prices = [...new Set([...(found.get(id)?.prices ?? []), ...items.map(networkPrice)])];
    const short = isSessionApp(id) ? modelName(id) : null;
    const kind = isSessionApp(id) ? capabilityOf(id).replaceAll("-", " ") : null;
    // Said with what it does, a name isn't taken for two: "Wan 2.2 text to video" is Wan 2.2, not also "Text to video".
    found.set(id, { id, name: modelWords(id), also: [short, short && `${short} ${kind}`, id.replace(/[-_/]+/g, " "), labels.find(({ app }) => app === id || app.startsWith(`${id}--`))?.name], prices, ...(kind ? { kind } : {}) });
  }
  return [...found.values()];
}

/** Everyone with an account, by each name the console knows them by. */
async function accounts(client: OperatorClient): Promise<Candidate[]> {
  const { data: actors } = await client.listActors();
  const ids = actors.map(({ actor_id }) => actor_id).filter((id) => id !== CONSOLE_CHAT_ACCOUNT);
  const [known, signedIn] = await Promise.all([actorNames(client, actors), namesOf(client, ids).catch(() => new Map<string, string>())]);
  return ids.map((id) => ({ id, name: plain(signedIn.get(id) ?? known[id] ?? id), also: [known[id]] }));
}

/** The waiting job that is meant: the only one, the only one of that person or model, or the oldest or newest of them. */
async function waiting(client: OperatorClient, words: string): Promise<{ one: Candidate } | { ask: string } | { said: string }> {
  const [{ data: jobs }, { data: actors }] = await Promise.all([client.listJobs(WINDOW), client.listActors()]);
  const queued = jobs.filter(({ state }) => state === "queued").sort((a, b) => a.created_at.localeCompare(b.created_at));
  if (queued.length === 0) return { said: "No jobs are waiting, so there is nothing to cancel. One that is running can’t be stopped." };
  const ids = [...new Set(queued.map(({ actor_id }) => actor_id))];
  const [known, signedIn] = await Promise.all([actorNames(client, actors), namesOf(client, ids).catch(() => new Map<string, string>())]);
  const whose = new Map(ids.map((id) => [id, plain(signedIn.get(id) ?? known[id] ?? id)]));
  const parts = spaced(words.replace(COMMAND, " ")).trim().split(" ").filter(Boolean);
  const those = queued.filter((job) => {
    const text = spaced(`${whose.get(job.actor_id)} ${known[job.actor_id] ?? ""} ${modelWords(job.app)} ${job.id}`);
    return parts.every((part) => text.includes(` ${part}`));
  });
  const newest = /\b(?:newest|latest|last)\b/i.test(words);
  const job = newest ? those.at(-1) : those[0];
  if (!job) return { said: `No waiting job matches that. ${queued.length === 1 ? "One is" : `${queued.length} are`} waiting: see Jobs.` };
  if (those.length > 1 && !newest && !/\b(?:oldest|first)\b/i.test(words)) return { ask: `${those.length} jobs like that are waiting. Which one, the oldest or the newest?` };
  return { one: { id: job.id, name: `${whose.get(job.actor_id)}’s ${modelWords(job.app)} job`, also: [] } };
}
