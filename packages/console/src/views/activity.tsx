"use client";

import { Badge, MultiSelect, cn } from "@livepeer/ui";
import { Bot, ChevronRight, KeyRound, Network, Settings2, UsersRound, Wallet, type LucideIcon } from "lucide-react";
import { useState, type ComponentType, type ReactNode } from "react";

import { ACTIVITY_KINDS, folded, isFiltered, type ActivityFilter, type ActivityKind, type Named, type Story, type Told } from "../components/activity";
import { TimeMenu } from "../components/activity-time";
import { ConsolePage } from "../components/parts";
import { Unfold } from "../components/unfold";
import { Clock, useDays } from "../components/when";
import type { ConsoleLinkProps } from "../shell/console-shell";

type PageLink = ComponentType<ConsoleLinkProps>;

const KINDS: Readonly<Record<ActivityKind, { label: string; icon: LucideIcon }>> = {
  money: { label: "Money", icon: Wallet },
  keys: { label: "Keys", icon: KeyRound },
  people: { label: "Team and people", icon: UsersRound },
  agents: { label: "Agents", icon: Bot },
  service: { label: "Models, jobs, reports", icon: Network },
  settings: { label: "Settings", icon: Settings2 },
};

export interface ActivityPerson {
  id: string;
  name: string;
  agent: boolean;
}

export interface ActivityViewProps {
  stories: ReadonlyArray<Story>;
  /** Everyone with a change in the record, agents too. */
  people: ReadonlyArray<ActivityPerson>;
  filter: ActivityFilter;
  onFilter: (filter: ActivityFilter) => void;
  /** Whether what was just chosen is on its way. */
  waiting: boolean;
  /** Where the changes before these are, and where the newest are when these aren't them. */
  older: string | null;
  newest: string | null;
  Link: PageLink;
}

const NOTHING_CHOSEN: ActivityFilter = { kinds: [], people: [], when: "any" };
const FIELD = "h-8 rounded-full text-[13px] md:w-48";
const step = "text-[13px] font-medium underline underline-offset-4";
const glyph = (Icon: LucideIcon): ReactNode => <Icon aria-hidden className="size-4 text-muted-foreground" strokeWidth={1.75} />;

/** Who changed what on the instance and when, a sentence each, newest first and a day at a time. */
export function ActivityView({ stories, people, filter, onFilter, waiting, older, newest, Link }: ActivityViewProps) {
  const dayOf = useDays();
  const [open, setOpen] = useState<string | null>(null);
  const days = new Map<string, Told[]>();
  for (const told of folded(stories, dayOf)) {
    const day = dayOf(told.story.at);
    days.set(day, [...(days.get(day) ?? []), told]);
  }
  const narrowed = isFiltered(filter);
  // An address can name someone with no change in the record. The menu still says that the list is narrowed.
  const unknown = filter.people.filter((id) => !people.some((person) => person.id === id)).map((id) => ({ id, name: "Someone else", agent: false }));
  const [agents, persons] = [people.filter(({ agent }) => agent), [...people.filter(({ agent }) => !agent), ...unknown]];
  const optionsFor = (some: ReadonlyArray<ActivityPerson>) => some.map(({ id, name, agent }) => ({ value: id, label: name, ...(agent ? { icon: glyph(Bot) } : {}) }));
  return (
    <ConsolePage title="Activity" description="Who changed what on this instance.">
      {people.length > 0 || narrowed ? (
        <div role="group" aria-label="Narrow the list" className="mb-3 grid grid-cols-2 gap-2 md:flex">
          <div className="min-w-0"><MultiSelect id="activity-kinds" className={FIELD} searchLabel="Kinds of change" all="All changes" values={filter.kinds} onValuesChange={(kinds) => onFilter({ ...filter, kinds })} groups={[{ options: ACTIVITY_KINDS.map((kind) => ({ value: kind, label: KINDS[kind].label, icon: glyph(KINDS[kind].icon) })) }]} /></div>
          {people.length > 1 || filter.people.length > 0 ? (
            <div className="min-w-0"><MultiSelect id="activity-people" className={FIELD} searchLabel="Find someone" all="Everyone" values={filter.people} onValuesChange={(chosen) => onFilter({ ...filter, people: chosen })} groups={agents.length > 0 ? [{ label: "People", options: optionsFor(persons) }, { label: "Agents", options: optionsFor(agents) }] : [{ options: optionsFor(persons) }]} /></div>
          ) : null}
          <div className="min-w-0 last:odd:col-span-2"><TimeMenu className={FIELD} value={filter.when} onChange={(when) => onFilter({ ...filter, when })} /></div>
        </div>
      ) : null}
      {stories.length === 0 ? (
        <div className="rounded-card border border-dashed border-input px-6 py-12 text-center text-[13px] text-muted-foreground">
          {narrowed ? (
            <>
              <p>No changes match.</p>
              <button type="button" onClick={() => onFilter(NOTHING_CHOSEN)} className={cn(step, "mt-2 text-foreground")}>Show all changes</button>
            </>
          ) : newest ? "There are no older changes." : "Nothing has been changed yet. Each change to keys, funding, models, settings and the team appears here."}
        </div>
      ) : (
        <div aria-busy={waiting} className={cn("space-y-4 text-[13px] leading-[18px] transition-opacity duration-200", waiting && "opacity-60")}>
          {[...days].map(([day, told]) => (
            <section key={day} aria-label={day}>
              {/* It stays at the top while its day is read, so it covers the lines that pass under it. */}
              <h2 className="sticky top-0 z-10 bg-panel px-4 py-2 font-medium text-foreground">{day}</h2>
              <ul className="divide-y divide-hairline overflow-hidden rounded-card border border-hairline bg-card">
                {told.map((one) => <Line key={one.story.id} told={one} open={open === one.story.id} onToggle={() => setOpen(open === one.story.id ? null : one.story.id)} Link={Link} />)}
              </ul>
            </section>
          ))}
        </div>
      )}
      {older || newest ? (
        <nav aria-label="More changes" className="mt-4 flex gap-5">
          {newest ? <Link href={newest} className={step}>Newest</Link> : null}
          {older ? <Link href={older} className={step}>Older</Link> : null}
        </nav>
      ) : null}
    </ConsolePage>
  );
}

function NameOf({ named: { name, href }, Link }: { named: Named; Link: PageLink }) {
  const look = "font-medium text-foreground";
  return href ? <Link href={href} className={cn(look, "underline-offset-4 hover:underline")}>{name}</Link> : <span className={look}>{name}</span>;
}

/** One change, or several told as one. It opens to what the sentence leaves out, where there is anything. */
function Line({ told: { story, each }, open, onToggle, Link }: { told: Told; open: boolean; onToggle: () => void; Link: PageLink }) {
  const facts: Array<readonly [label: string, value: string, code?: boolean]> = [
    ...(story.failed ? [["Why", story.failed] as const] : []),
    ...story.more,
    ...(story.phone ? [["From", story.phone] as const] : []),
    ...(story.target ? [["ID", story.target, true] as const] : []),
  ];
  const opens = each !== null || facts.length > 0;
  const Icon = story.kind ? KINDS[story.kind].icon : null;
  return (
    <li className={cn("transition-colors duration-200", open && "bg-hover")}>
      {/* The arrow is what opens it for a keyboard. For a pointer the whole line does. */}
      <div onClick={(event) => opens && !(event.target as Element).closest("a, button") && onToggle()} className={cn("flex items-start gap-3 px-4 py-[11px] transition-colors duration-200", opens && "cursor-pointer", !open && "hover:bg-hover")}>
        {Icon ? <Icon aria-hidden className="mt-px size-4 shrink-0 text-subtle-foreground" strokeWidth={1.75} /> : <span aria-hidden className="size-4 shrink-0" />}
        <span className="min-w-0 flex-1">
          <span className="break-words text-muted-foreground">
            <span className="font-medium text-foreground">{story.who.name}</span>
            {story.who.agent ? <Bot role="img" aria-label="Agent" className="ml-1 inline size-3.5 align-[-2px]" strokeWidth={1.75} /> : null}{" "}
            {story.said.map((part, index) => (typeof part === "string" ? part : <NameOf key={index} named={part} Link={Link} />))}
            {story.failed ? <Badge tone="warn" className="-my-1 ml-2 align-[1px]">failed</Badge> : null}
          </span>
          {/* A phone has no room for it at the end of the line. */}
          <span className="mt-0.5 block text-[12px] tabular-nums text-subtle-foreground md:hidden"><Clock at={story.at} /></span>
        </span>
        <span className="hidden shrink-0 tabular-nums text-subtle-foreground md:block"><Clock at={story.at} /></span>
        {opens ? (
          <button type="button" aria-expanded={open} aria-label="Details" onClick={onToggle} className="-my-0.5 -mr-1 inline-flex size-[22px] shrink-0 items-center justify-center rounded-full text-subtle-foreground outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring">
            <ChevronRight aria-hidden className={cn("size-3.5 transition-transform duration-200", open && "rotate-90")} />
          </button>
        ) : <span aria-hidden className="-mr-1 w-[22px] shrink-0" />}
      </div>
      {opens ? (
        <Unfold open={open}>
          <div className="pb-2 pl-11 pr-4 md:pr-[46px]">
            {each ? (
              <ul className="divide-y divide-hairline border-t border-hairline">
                {each.map(({ id, at, about, target }) => (
                  <li key={id} className="flex justify-between gap-6 py-2">
                    {about ? <NameOf named={about} Link={Link} /> : <span className="min-w-0 break-all font-mono text-[12px] text-muted-foreground">{target ?? "Not named"}</span>}
                    <span className="shrink-0 tabular-nums text-subtle-foreground"><Clock at={at} /></span>
                  </li>
                ))}
              </ul>
            ) : (
              <dl className="divide-y divide-hairline border-t border-hairline">
                {facts.map(([label, value, code]) => (
                  <div key={label} className="flex justify-between gap-6 py-2">
                    <dt className="shrink-0 text-muted-foreground">{label}</dt>
                    <dd className={cn("min-w-0 text-right", code ? "break-all font-mono text-[12px]" : "break-words")}>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </Unfold>
      ) : null}
    </li>
  );
}
