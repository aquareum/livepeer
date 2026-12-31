import "server-only";

import {
  ACCOUNT_COSTS_MAX,
  SERVER_PROGRAMS,
  costFigures,
  costsByAccount,
  costsByApp,
  dollarWords,
  hereZone,
  lastDays,
  ranMs,
  waitedMs,
  wasCancelled,
  whatHappened,
  type DeskFinding,
  type DeskLookup,
  type EngineJob,
  type FoundRow,
  type InstancePart,
  type OperatorClient,
  type ServerProgram,
  type Trouble,
} from "@livepeer/api-client";
import { byModel } from "@livepeer/api-client/makes";
import { host, label, span } from "@livepeer/console/format";

import { capabilityRows } from "../operator/capability-rows";
import { readStanding } from "../operator/funding";
import { jobsHref } from "../operator/list-href";
import { matchesJob } from "../operator/job-filter";
import { actorNames } from "../operator/names";
import { namesOf } from "../operator/users";
import { plain } from "./plain";

/** The most jobs the engine lists. */
const WINDOW = 500;
const ROWS = 5;
/** What each part with a version of its own is called, and what is said once it has a newer one. */
const PARTS: Record<InstancePart, { said: string; ready: string }> = {
  engine: { said: "the engine", ready: "An engine update is ready" },
  discovery: { said: "the list of GPU operators", ready: "A GPU operator list update is ready" },
  payments: { said: "payments", ready: "A payments update is ready" },
  wallet: { said: "the wallet", ready: "A wallet update is ready" },
  identity: { said: "sign-in", ready: "A sign-in update is ready" },
};
/** "Is there an update?", "Update the engine". Not "any update on the failed jobs?", nor "update the markup". */
const UPDATE_WORDS = /^(?!.*\b(?:jobs?|videos?|markups?|prices?|models?|plans?|credits?|operators?)\b).*(?:\b(?:updates?|upgrades?)\b|\bup[- ]to[- ]date\b|\bout of date\b|\b(?:new|newer|newest|latest) (?:version|release)\b)/i;
/** Asks about the programs themselves, and not about someone's jobs: "which jobs are stuck?" is answered with the jobs. */
const LOG_WORDS = /\blogs?\b|^\W*why\b(?!.*[’']s\b).*\bstuck\b|^(?!.*\b(?:jobs?|models?|who)\b).*\bcrash\w*|\b(?:engine|server|discovery)\b.*\b(?:wrong|down|errors?|broken?|fail\w*|problems?|trouble|working|ok|okay)\b|\b(?:wrong|errors?|problems?|trouble)\b.*\b(?:engine|server|console|discovery)\b|\bwhat(?:['’]s| is| went| has gone| happened)\b.*\bwrong\W*$/i;
/** Someone who may not read the log is told so only where they name it. Anything else gets the answer their role allows. */
const LOG_NAMED = /\b(?:server|engine|console|discovery|error)(?:['’]s)? logs?\b|\b(?:the|show|read|see) logs?\b/i;
/** How many jobs the model is shown one by one. */
const LISTED = 8;

/** To the cent, as a sentence says it. Less than a cent is said in full. */
const money = (usd: number): string => dollarWords(usd >= 0.01 ? Math.round(usd * 100) / 100 : usd);
const many = (count: number, one: string, more = `${one}s`): string => `${count} ${count === 1 ? one : more}`;

interface Period {
  days: 1 | 7 | 30;
  words: string;
}
const WEEK: Period = { days: 7, words: "in the last 7 days" };
/** The same days, as the Jobs page has them. */
const WHEN = { 1: "today", 7: "week", 30: "month" } as const;
/** "This week" is the last 7 days, as it is on Home and Costs. */
function periodIn(words: string): Period | null {
  if (/\b(today|tonight|this morning)\b/i.test(words)) return { days: 1, words: "today" };
  if (/\bmonth\b|30 days/i.test(words)) return { days: 30, words: "in the last 30 days" };
  if (/\bweek\b|7 days/i.test(words)) return WEEK;
  return null;
}

/** Everyday words a question can hold beside a name, a model or an id. */
const FILLER = /\b(the|a|an|jobs?|did|do|does|why|what|which|who|how|many|much|is|are|was|were|be|have|has|had|any|all|every|everyone|everybody|everything|anyone|people|models?|there|this|that|these|last|in|on|for|by|of|to|and|today|yesterday|week|month|days?|\d+|failed|fail|failing|failures?|crash(?:ed|es|ing)?|stuck|waiting|queued|running|succeeded|uncertain|slow|slowest|happen(ed|ing)?|recent|recently|latest|went|wrong|person|spent|spending|spend|cost|left|me|my|our|show|tell|about)\b/gi;
const nameIn = (words: string): string => words.replace(FILLER, " ").replace(/[?.,!:"“”]/g, " ").replace(/\s+/g, " ").trim();

const counted = <K extends string>(values: ReadonlyArray<K>): Array<[K, number]> => [...values.reduce((sums, value) => sums.set(value, (sums.get(value) ?? 0) + 1), new Map<K, number>())].sort((a, b) => b[1] - a[1]);
const operatorOf = (job: EngineJob): string | null => job.attempts.at(-1)?.orchestrator_url ?? null;
const hasFailed = (job: EngineJob): boolean => (job.state === "failed" || job.state === "uncertain") && !wasCancelled(job);

/** What the console's chat may read (`docs/console-chat.md`, section 3). `client` holds the reader token and no other, so nothing here can change anything. */
export function consoleLookups(client: OperatorClient, zone = hereZone(), now = () => new Date(), /** Whether whoever asks may read the server's log. */ mayReadLogs = false): DeskLookup[] {
  const since = (period: Period): number => (lastDays(zone, period.days, now())[0] as Date).getTime();
  /** The same days, as costs are asked for: back from now to where the first of them began. */
  const daysOf = (period: Period): number => (now().getTime() - since(period)) / 86_400_000;
  const clock = new Intl.DateTimeFormat("en-US", { timeZone: zone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  let names: Promise<Record<string, string>> | null = null;
  /** Names as the console shows them, sign-in's own where it is asked for. */
  const everyone = () => (names ??= client.listActors().then(({ data }) => actorNames(client, data)));

  const jobs = async (words: string): Promise<DeskFinding> => {
    const [{ data: all }, known] = await Promise.all([client.listJobs(WINDOW), everyone()]);
    const period = periodIn(words) ?? WEEK;
    const from = since(period);
    const recent = all.filter((job) => Date.parse(job.created_at) >= from);
    const asked = nameIn(words);
    const about = asked ? recent.filter((job) => matchesJob(job, asked, known[job.actor_id])) : recent;
    // A word that names nothing here was part of the question.
    const those = about.length > 0 ? about : recent;
    const state = /fail|wrong|error|broke|crash/i.test(words) ? "failed" : /wait|queue|stuck/i.test(words) ? "waiting" : /running|now\b/i.test(words) ? "running" : null;
    const picked = those.filter((job) => (state === "failed" ? hasFailed(job) : state === "waiting" ? job.state === "queued" : state === "running" ? job.state === "running" : true));
    const nameOf = (job: EngineJob) => plain(known[job.actor_id] ?? job.actor_id);
    const line = (job: EngineJob) => {
      const ran = ranMs(job);
      const waited = waitedMs(job, now().getTime());
      const by = operatorOf(job);
      return [clock.format(new Date(job.created_at)), label(job.app), nameOf(job), job.state === "queued" ? "waiting" : job.state, hasFailed(job) ? whatHappened(job) : "", by ? `GPU operator ${host(by)}` : "", waited && waited > 60_000 ? `waited ${span(waited)}` : "", ran === null ? "" : `ran ${span(ran)}`].filter(Boolean).join(", ");
    };
    const states = counted(those.map((job) => (hasFailed(job) ? "failed" : wasCancelled(job) ? "cancelled" : job.state === "queued" ? "waiting" : job.state)));
    const failed = those.filter(hasFailed);
    const why = counted(failed.map(whatHappened));
    const models = counted(failed.map((job) => label(job.app)));
    const operators = counted(failed.flatMap((job) => (operatorOf(job) ? [host(operatorOf(job) as string)] : [])));
    const worked = models[0] && those.filter((job) => label(job.app) === models[0]?.[0] && job.state === "succeeded").length;
    const said = (): string => {
      if (those.length === 0) return `Nothing has run ${period.words}.`;
      if (state === "failed" || state === null) {
        if (failed.length === 0) return `${many(those.length, "job")} ${period.words}, and none failed.`;
        const same = failed.length > 1 ? "Most often: " : "";
        const where = models.length === 1 && failed.length > 1 ? ` All were ${models[0]?.[0]}.` : "";
        return `${failed.length} of ${many(those.length, "job")} failed ${period.words}.${where} ${same}${why[0]?.[0] ?? ""}`.trim();
      }
      return picked.length === 0 ? `No jobs are ${state} right now.` : `${many(picked.length, "job is", "jobs are")} ${state} right now.`;
    };
    const rows = picked.slice(0, ROWS).map((job): FoundRow => ({ label: nameOf(job), note: hasFailed(job) ? whatHappened(job).replace(/\.$/, "") : label(job.app), value: clock.format(new Date(job.created_at)), app: job.app, job: job.id }));
    return {
      title: `Read ${many(those.length, "job")}`,
      detail: [`${period.words.charAt(0).toUpperCase()}${period.words.slice(1)}`, about.length > 0 && asked ? `about ${asked}` : "", all.length >= WINDOW && Date.parse(all.at(-1)?.created_at ?? "") > from ? `the newest ${WINDOW} only` : ""].filter(Boolean).join(", "),
      text: [
        `Jobs ${period.words}: ${those.length}. ${states.map(([name, count]) => `${name} ${count}`).join(", ")}.`,
        ...(failed.length > 0
          ? [`Why they failed: ${why.map(([reason, count]) => `${reason} (${count})`).join(" ")}`, `Models that failed: ${models.slice(0, 5).map(([name, count]) => `${name} (${count})`).join(", ")}.`, ...(operators.length > 0 ? [`GPU operators they failed on: ${operators.slice(0, 5).map(([name, count]) => `${name} (${count})`).join(", ")}.`] : []), ...(worked ? [`${models[0]?.[0]} also succeeded ${many(worked, "time")}.`] : [])]
          : []),
        ...(asked && about.length === 0 ? [`No job names "${asked.slice(0, 60)}".`] : []),
        `The newest ${Math.min(picked.length, LISTED)}${state ? ` ${state}` : ""}:`,
        ...picked.slice(0, LISTED).map((job) => `- ${line(job)}`),
      ].join("\n"),
      said: said(),
      rows: state === null ? [] : rows,
      ...(state !== null && picked.length > rows.length
        ? { more: { label: `See all ${picked.length} in Jobs`, href: jobsHref({ statuses: [state === "waiting" ? "queued" : state], people: [], models: [], when: WHEN[period.days], search: about.length > 0 ? asked : "" }) } }
        : {}),
      jobs: state === null ? [] : picked.map((job) => job.id),
    };
  };

  const spending = async (words: string): Promise<DeskFinding> => {
    const period = periodIn(words) ?? WEEK;
    const days = daysOf(period);
    const [{ data: whole }, { data: actors }, customers] = await Promise.all([client.getCostSummary(days), client.listActors(), client.provider.features.customers ? client.provider.customers.list() : []]);
    const seen = [...actors.map(({ actor_id: id, last_seen_at: at }) => ({ id, at })), ...customers.map(({ id, last_used_at: at }) => ({ id, at }))].sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
    const ids = [...new Set(seen.map(({ id }) => id))].slice(0, ACCOUNT_COSTS_MAX);
    const [{ data: costs }, known, signedIn] = await Promise.all([client.getAccountCosts(ids, days), everyone(), namesOf(client, ids).catch(() => new Map<string, string>())]);
    const people = costsByAccount(ids.map((id) => ({ id, name: plain(signedIn.get(id) ?? known[id] ?? id) })), costs, null);
    const top = people.slice(0, ROWS);
    const left = await Promise.all(top.map(({ id }) => client.provider.budgets.getAllocation(id).then((allocation) => (allocation ? Number(allocation.available.amount) : null), () => null)));
    const models = costsByApp(whole, null).slice(0, ROWS);
    const total = costFigures(whole.by_app, null);
    const byModel = /\bmodels?\b/i.test(words);
    const leftWords = (index: number): string | null => (left[index] === null || left[index] === undefined ? null : `${money(left[index])} left`);
    const first = byModel ? models[0] && { name: label(models[0].id), spent: models[0].spent } : top[0];
    return {
      title: "Read the spending",
      detail: `${period.words.charAt(0).toUpperCase()}${period.words.slice(1)}, ${many(people.length, "account")}`,
      text: [
        `Paid to the network ${period.words}: ${money(total.spent)} for ${many(total.jobs, "job")}, of which ${money(total.failed)} went on jobs that failed.`,
        "Who spent the most:",
        ...top.map(({ name, spent, jobs: ran }, index) => `- ${name}: ${money(spent)}, ${many(ran, "job")}${leftWords(index) ? `, ${leftWords(index)} in their budget` : ""}`),
        "By model:",
        ...models.map(({ id, spent, jobs: ran }) => `- ${label(id)}: ${money(spent)}, ${many(ran, "job")}`),
      ].join("\n"),
      said: first ? `${first.name} spent the most ${period.words}: ${money(first.spent)} of ${money(total.spent)}.` : `Nothing was spent ${period.words}.`,
      rows: byModel ? models.map(({ id, spent, jobs: ran }) => ({ label: label(id), note: many(ran, "job"), value: money(spent), app: id })) : top.map(({ name, spent }, index) => ({ label: name, note: leftWords(index), value: money(spent) })),
      more: { label: "See all in Costs", href: "/console/costs" },
    };
  };

  const funding = async (): Promise<DeskFinding> => {
    const { standing, sure } = await readStanding(client);
    const says = { active: "There is enough for now.", at_risk: "That is running low.", blocked: "Jobs can’t run until money is added." }[standing.state];
    const said = `${money(standing.left_usd)} is left in Funding. ${sure ? says : ""}`.trim();
    return { title: "Read Funding", detail: "What is left to pay for jobs", text: `Left to pay for jobs: ${money(standing.left_usd)}. ${sure ? says : "Whether that is enough couldn't be worked out."} Never estimate how long it will last.`, said };
  };

  const health = async (): Promise<DeskFinding> => {
    const [{ data: state }, { data: latest }] = await Promise.all([client.getEngineHealth(), client.listJobs(100)]);
    const failed = latest.filter(hasFailed).length;
    const wrong = [
      ...(state.ready ? [] : ["The engine isn’t ready to take jobs."]),
      ...(state.discovery_fresh ? [] : ["The list of what the network offers is out of date."]),
      ...(state.cost_sync_error ? ["Costs aren’t being read from the network."] : []),
      ...((state.oldest_queued_s ?? 0) > 600 ? [`A job has waited ${span((state.oldest_queued_s ?? 0) * 1000)}.`] : []),
    ];
    return {
      title: "Checked how it’s running",
      detail: `The engine and the newest ${many(latest.length, "job")}`,
      text: [`Engine: ${state.ready ? "ready" : "not ready"}, version ${state.version}.`, `Network list: ${state.discovery_fresh ? "up to date" : "out of date"}.`, `Costs: ${state.cost_sync_error ? "not being read" : "being read"}.`, `Running now: ${state.running_jobs}. Waiting: ${state.queued_jobs}.`, `Of the newest ${latest.length} jobs, ${failed} failed.`, "Whether there is a newer version, and what the server's own log says, can't be read here."].join("\n"),
      said: wrong.length > 0 ? wrong.join(" ") : `Everything is running. ${many(state.running_jobs, "job is", "jobs are")} running and ${state.queued_jobs} waiting. ${failed} of the newest ${latest.length} failed.`,
    };
  };

  const models = async (words: string): Promise<DeskFinding> => {
    const [{ rows }, { data: ran }] = await Promise.all([capabilityRows(client), client.listJobs(WINDOW)]);
    const asked = nameIn(words.replace(/\bmodels?\b|\bswitched\b|\bon\b|\boff\b/gi, " ")).toLowerCase();
    const named = asked ? rows.filter(({ offering }) => label(offering.app).toLowerCase().includes(asked)) : [];
    const listed = named.length > 0 ? named : rows;
    // Counted as the Models page counts them: a model once, however many sizes it comes in.
    const each = byModel(listed, ({ offering }) => offering);
    const offered = each.filter(({ items }) => items.some(({ allowed, setting }) => allowed && setting.enabled)).length;
    const shown = listed.map(({ offering: { app }, allowed, setting }) => {
      const those = ran.filter((job) => job.app === app && (job.state === "succeeded" || hasFailed(job)));
      return { app, name: label(app), on: allowed && setting.enabled, jobs: those.length, failed: those.filter(hasFailed).length };
    });
    const used = [...shown].sort((a, b) => b.jobs - a.jobs);
    const failing = /fail|worst|error|broke/i.test(words);
    const rate = (row: (typeof shown)[number]) => row.failed / Math.max(1, row.jobs);
    const ordered = failing ? used.filter(({ failed }) => failed > 0).sort((a, b) => rate(b) - rate(a)) : used;
    const worst = failing ? ordered[0] : undefined;
    const off = shown.filter(({ on }) => !on);
    return {
      title: `Read ${many(each.length, "model")}`,
      detail: "Which are on, and how their latest jobs went",
      text: [`${each.length} models, ${each.length - offered} switched off${off.length > 0 ? `: ${off.slice(0, 10).map(({ name }) => name).join(", ")}` : ""}.`, failing ? "Failing the most:" : "Used the most:", ...ordered.slice(0, 12).map(({ name, on, jobs: count, failed }) => `- ${name}: ${on ? "on" : "off"}, ${many(count, "recent job")}, ${failed} failed`)].join("\n"),
      said: worst ? `${worst.name} fails the most: ${worst.failed} of ${many(worst.jobs, "recent job")}.` : `${many(offered, "model is", "models are")} on and ${each.length - offered} off.${used[0]?.jobs ? ` ${used[0].name} is used the most.` : ""}`,
      rows: ordered.filter(({ jobs: count }) => count > 0).slice(0, ROWS).map(({ app, name, on, jobs: count, failed }) => ({ label: name, note: on ? null : "off", value: failed > 0 ? `${failed} of ${count} failed` : many(count, "job"), app })),
      more: { label: "See all in Models", href: "/console/models" },
    };
  };

  const compute = async (): Promise<DeskFinding> => {
    const { data: operators } = await client.listComputeOperators();
    const worst = operators.filter(({ failures }) => failures > 0).sort((a, b) => b.failures / b.jobs - a.failures / a.jobs)[0];
    const worstFirst = [...operators].sort((a, b) => b.failures / Math.max(1, b.jobs) - a.failures / Math.max(1, a.jobs) || b.jobs - a.jobs);
    return {
      title: `Read ${many(operators.length, "GPU operator")}`,
      detail: "How their latest jobs went",
      text: worstFirst.slice(0, 12).map(({ orchestrator_url: url, jobs: ran, failures, median_response_ms: median, status }) => `- ${host(url)}: ${many(ran, "job")}, ${failures} failed${median === null ? "" : `, usually ${span(median)}`}${status === "blocked" ? ", blocked" : ""}`).join("\n") || "None has run a job yet.",
      said: operators.length === 0 ? "No GPU operator has run a job here yet." : worst ? `${host(worst.orchestrator_url)} fails the most: ${worst.failures} of ${many(worst.jobs, "job")}.` : `${many(operators.length, "GPU operator has", "GPU operators have")} run jobs here, and none has failed one lately.`,
      rows: worstFirst.slice(0, ROWS).map(({ orchestrator_url: url, jobs: ran, failures, median_response_ms: median }) => ({ label: host(url), note: median === null ? null : `usually ${span(median)}`, value: failures > 0 ? `${failures} of ${ran} failed` : many(ran, "job") })),
      more: { label: "See all in Compute", href: "/console/compute" },
    };
  };

  /** Answered from here alone: a log can hold anything, so no model is shown any of it, and "said" never repeats a line we don't know. */
  const logs = async (words: string): Promise<DeskFinding> => {
    if (!mayReadLogs) return { title: "Nothing was read", detail: "The server’s log is for owners", text: "", said: "Only an owner can read what the server wrote. Ask one of them to look." };
    const named = [...(/\bengine\b/i.test(words) ? (["engine"] as const) : []), ...(/\b(console|studio|app)\b/i.test(words) ? (["console"] as const) : []), ...(/\bdiscovery\b|\blist of gpu/i.test(words) ? (["discovery"] as const) : [])];
    const [{ data: { troubles, read, silent } }, { data: can }] = await Promise.all([client.getServerTroubles(named), client.listRestartable()]);
    const names = (programs: ReadonlyArray<ServerProgram>) => new Intl.ListFormat("en").format(programs.map((program) => SERVER_PROGRAMS[program].said));
    const clockOnly = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" });
    const day = new Intl.DateTimeFormat("en-US", { timeZone: zone, dateStyle: "short" });
    const at = (when: string) => `${day.format(new Date(when)) === day.format(now()) ? "" : "yesterday "}at ${clockOnly.format(new Date(when))}`;
    const often = ({ count, last }: Trouble) => (count === 1 ? `once, ${at(last)}` : `${count} times, last ${at(last)}`);
    const [latest, ...others] = troubles;
    const unread = silent.length > 0 ? ` I couldn’t reach the log of ${names(silent)}.` : "";
    const over = latest && now().getTime() - Date.parse(latest.last) > 30 * 60_000 ? " It hasn’t happened since." : "";
    // Only GPU operators that don't answer, which is nothing wrong here: said as that, however many they are.
    const away = latest?.unanswered && !over ? troubles.filter(({ last }) => now().getTime() - Date.parse(last) <= 30 * 60_000) : [];
    const said = (): string => {
      if (read.length === 0) return silent.length > 0 ? `I couldn’t reach the log of ${names(silent)}. It may be down, or not updated yet.` : "Nothing here keeps the server’s log, so I can’t read it.";
      if (!latest) return `Nothing went wrong in the last 24 hours, by what ${names(read)} wrote.${unread}`;
      if (away.length > 0 && away.length === latest.unanswered?.of) return `None of the GPU operators is answering, so nothing can be made. They’re asked again every half minute.${unread}`;
      if (away.length > 0) return `${away.length === 1 ? latest.means : `${away.length} GPU operators aren’t answering`}. Nothing is wrong here: the others still work, and ${away.length === 1 ? "it’s" : "they’re"} asked again every half minute.${unread}`;
      const what = latest.means ?? `Something went wrong in ${SERVER_PROGRAMS[latest.program].said} that I don’t know. It’s below as it was written`;
      return `${what}. It happened ${often(latest)}.${over}${others.length > 0 ? ` ${others.length === 1 ? "One other thing" : `${others.length} other things`} went wrong too.` : ""}${unread}`;
    };
    // Offered while it is still going wrong and starting it again could help. Asking for it looks again at whether anything would be lost.
    const again = latest && !over && !latest.unanswered ? can.find((program) => program === latest.program) : undefined;
    const restart: FoundRow[] = again ? [{ label: `Restart ${SERVER_PROGRAMS[again].said}`, note: "It may help", value: "", says: `Restart ${SERVER_PROGRAMS[again].said}` }] : [];
    return {
      title: read.length === 0 ? "Looked for the server’s log" : named.length === 1 && read[0] ? `Read what ${SERVER_PROGRAMS[read[0]].said} wrote` : "Read what the server wrote",
      detail: read.length === 0 ? "None could be read" : `The last 24 hours, from ${names(read)}`,
      text: "",
      said: said(),
      rows: [...troubles.slice(0, ROWS).map((trouble): FoundRow => ({ label: trouble.means ?? `${trouble.text.charAt(0).toUpperCase()}${trouble.text.slice(1)}`, note: `${trouble.unanswered?.why ?? SERVER_PROGRAMS[trouble.program].label}, ${often(trouble)}`, value: "", lines: trouble.lines })), ...restart],
    };
  };

  /** Answered from here alone, since what is newest is a fact and the way to it a link. */
  const updates = async (): Promise<DeskFinding> => {
    const { by, state, parts, follows, href, command, version, next, install } = (await client.getUpdates()).data;
    const names = new Intl.ListFormat("en").format(parts.map((part) => PARTS[part].said));
    const themselves = follows ? " The console and Studio update themselves." : "";
    const start = by === "helper" && next ? { version: next } : { ...(href ? { href } : {}), ...(command ? { command } : {}) };
    const lost = "Videos being made are lost.";
    const found = (said: string, update?: DeskFinding["update"]): DeskFinding => ({ title: "Checked for updates", detail: by === "command" || by === "helper" ? "This version, beside the newest on GitHub" : "What runs here, beside the newest versions", text: "", said, ...(update ? { update: { ...update, ...start } } : {}) });
    if (state === "unreachable") return found("I couldn’t reach GitHub to check. Try again in a moment.");
    if (by === "host") return found("I can’t tell from here. Look where this is hosted.");
    if (state === "current") return found(`No, everything is up to date.${themselves}`);
    if (install && !["done", "went_back", "failed", "cancelled"].includes(install.state)) return found(`${install.version} is being installed now. System shows how it’s going.`);
    if (by === "helper" && next) return found(`Yes, ${next} is ready. You have ${version}.`, { title: `Livepeer ${next} is ready`, effect: "Videos being made finish first, and your records are backed up. The console is away for a minute or two, and the old version comes back by itself if the new one doesn’t work." });
    if (by === "command" && next) return found(`Yes, ${next} is ready. You have ${version}.`, { title: `Livepeer ${next} is ready`, effect: "Paste this on your server, in Livepeer’s folder. It waits for videos being made, and goes back by itself if the new version doesn’t work." });
    if (by === "command") {
      const effect = `Paste this on your server, in Livepeer’s folder. ${lost}`;
      return state === "ready" ? found("Yes, there’s a newer version.", { title: "An update is ready", effect }) : found("I can’t tell how old this version is. Updating once lets me tell from then on.", { title: "Get the newest version", effect });
    }
    if (state === "unknown") return found(`I can’t tell yet, but GitHub can.${themselves}`, { title: "Check on GitHub", effect: "Press Run workflow and approve it. That only lists what would change." });
    const after = parts.includes("engine") ? ` ${lost}` : parts.some((part) => part === "payments" || part === "wallet") ? " Jobs may wait while payments restart." : "";
    return found(`Yes, for ${names}.${themselves}`, { title: parts.length === 1 && parts[0] ? PARTS[parts[0]].ready : "Updates are ready", effect: `Start it on GitHub and approve it there. Everything is backed up first.${after}` });
  };

  return [
    { name: "updates", about: "whether a newer version of the engine, the console or the rest is ready. Takes nothing", doing: "Checking for updates", asked: UPDATE_WORDS, run: updates, unseen: true },
    { name: "logs", about: "what went wrong on the server itself: the engine, the console. Takes nothing", doing: "Reading what the server wrote", asked: mayReadLogs ? LOG_WORDS : LOG_NAMED, run: logs, unseen: true },
    { name: "spending", about: "who and which models cost the most, and what people have left. Can take: today, week or month, and models", doing: "Adding up the spending", asked: /\b(spen[dt]\w*|costs?|expensive|bill)\b/i, run: spending },
    { name: "funding", about: "how much money is left to pay for jobs. Takes nothing", doing: "Looking at Funding", asked: /\b(funding|funds|money|balance|left|eth|run(ning)? out)\b/i, run: funding },
    { name: "operators", about: "the GPU operators that ran jobs, their speed and failures. Takes nothing", doing: "Looking at the GPU operators", asked: /\b(operators?|gpus?|compute|orchestrators?)\b/i, run: compute },
    { name: "models", about: "which models are on or off, how much each is used and fails. Can take: a model's name", doing: "Looking at the models", asked: /\bmodels?\b/i, run: models },
    { name: "jobs", about: "what ran, what failed and why. Can take: failed, waiting or running; today, week or month; a name", doing: "Looking at the jobs", asked: /\b(jobs?|fail\w*|waiting|queue\w*)\b/i, run: jobs },
    { name: "health", about: "whether the service is up, how many jobs run and wait, and its version. Takes nothing", doing: "Checking how it’s running", asked: /\b(health\w*|running|working|slow\w*|down|broken|okay|ok|version|well)\b/i, run: health },
  ];
}
