"use client";

import { Badge, Select, cn } from "@livepeer/ui";
import { Bot, ChevronRight, KeyRound, Network, Settings2, UsersRound, Wallet, type LucideIcon } from "lucide-react";
import { Fragment, useState, type ComponentType, type ReactNode } from "react";

import { ConsolePage } from "../components/parts";
import { Unfold } from "../components/unfold";
import { Clock, useDays } from "../components/when";
import type { ConsoleLinkProps } from "../shell/console-shell";

export type ActivityKind = "money" | "keys" | "people" | "network" | "settings";

/** A change in words. In `said`, plain text is quiet and `{ name }` is what it was made to, with its page when it has one. */
export interface Story {
  id: string;
  at: string;
  who: string;
  agent?: boolean;
  kind: ActivityKind;
  said: ReadonlyArray<string | { name: string; href?: string }>;
  failed?: string;
  facts: ReadonlyArray<readonly [string, string, "code"?]>;
  /** The changes folded into this one, newest first. */
  each?: ReadonlyArray<{ name: string; at: string }>;
}

const KINDS: Record<ActivityKind, { label: string; icon: LucideIcon }> = {
  money: { label: "Money", icon: Wallet },
  keys: { label: "Keys", icon: KeyRound },
  people: { label: "Team and people", icon: UsersRound },
  network: { label: "Models and jobs", icon: Network },
  settings: { label: "Settings", icon: Settings2 },
};

function Sentence({ story, Link }: { story: Story; Link: ComponentType<ConsoleLinkProps> }) {
  return (
    <span className="min-w-0 break-words text-muted-foreground">
      <span className="font-medium text-foreground">{story.who}</span>
      {story.agent ? <Bot role="img" aria-label="Agent" className="ml-1 inline size-3.5 align-[-2px]" strokeWidth={1.75} /> : null}{" "}
      {story.said.map((part, index) =>
        typeof part === "string" ? <Fragment key={index}>{part}</Fragment>
        : part.href ? <Link key={index} href={part.href} className="font-medium text-foreground underline-offset-4 hover:underline">{part.name}</Link>
        : <span key={index} className="font-medium text-foreground">{part.name}</span>,
      )}
      {story.failed ? <Badge tone="warn" className="-my-1 ml-2 align-[1px]">failed</Badge> : null}
    </span>
  );
}

export function ActivityStoryView({ stories, people, Link }: { stories: ReadonlyArray<Story>; people: ReadonlyArray<string>; Link: ComponentType<ConsoleLinkProps> }) {
  const dayOf = useDays();
  const [kind, setKind] = useState<ActivityKind | "all">("all");
  const [person, setPerson] = useState("all");
  const [open, setOpen] = useState<string | null>(null);
  const shown = stories.filter((story) => (kind === "all" || story.kind === kind) && (person === "all" || story.who === person));
  const days = [...new Set(shown.map(({ at }) => dayOf(at)))];
  const icon = (Icon: LucideIcon): ReactNode => <Icon aria-hidden className="size-4 text-muted-foreground" strokeWidth={1.75} />;
  const field = "h-8 rounded-full px-3 text-[13px]";
  return (
    <ConsolePage title="Activity" description="Who changed what on this instance.">
      <div className="mb-3 flex gap-2">
        <div className="w-full md:w-48"><Select id="activity-kind" className={field} searchLabel="Changes to" value={kind} onValueChange={setKind} groups={[{ options: [{ value: "all" as const, label: "All changes" }, ...(Object.keys(KINDS) as ActivityKind[]).map((value) => ({ value, label: KINDS[value].label, icon: icon(KINDS[value].icon) }))] }]} /></div>
        <div className="w-full md:w-48"><Select id="activity-person" className={field} searchLabel="Changes by" value={person} onValueChange={setPerson} groups={[{ options: [{ value: "all", label: "Everyone" }, ...people.map((name) => ({ value: name, label: name }))] }]} /></div>
      </div>
      <div className="overflow-hidden rounded-card border border-hairline bg-card text-[13px] leading-[18px]">
        {days.map((day) => (
          <section key={day} aria-label={day} className="border-b border-hairline last:border-b-0">
            <h2 className="border-b border-hairline bg-foreground/[0.025] px-4 py-1.5 text-[12px] font-medium text-muted-foreground">{day}</h2>
            <ul className="divide-y divide-hairline">
              {shown.filter(({ at }) => dayOf(at) === day).map((story) => {
                const Icon = KINDS[story.kind].icon;
                const expanded = open === story.id;
                const more = story.each !== undefined || story.failed !== undefined || story.facts.length > 0;
                return (
                  <li key={story.id} className={cn("transition-colors duration-200", expanded && "bg-hover")}>
                    <div onClick={(event) => more && !(event.target as Element).closest("a, button") && setOpen(expanded ? null : story.id)} className={cn("flex items-start gap-3 px-4 py-[11px] transition-colors duration-200", more && "cursor-pointer", !expanded && "hover:bg-hover")}>
                      <Icon aria-hidden className="mt-px size-4 shrink-0 text-subtle-foreground" strokeWidth={1.75} />
                      <span className="min-w-0 flex-1">
                        <Sentence story={story} Link={Link} />
                        <span className="mt-0.5 block text-[12px] tabular-nums text-subtle-foreground md:hidden"><Clock at={story.at} /></span>
                      </span>
                      <span className="hidden shrink-0 tabular-nums text-subtle-foreground md:block"><Clock at={story.at} /></span>
                      {more ? <button type="button" aria-expanded={expanded} aria-label="Details" onClick={() => setOpen(expanded ? null : story.id)} className="-my-0.5 -mr-1 inline-flex size-[22px] shrink-0 items-center justify-center rounded-full text-subtle-foreground hover:text-foreground">
                        <ChevronRight className={cn("size-3.5 transition-transform duration-200", expanded && "rotate-90")} />
                      </button> : <span className="-mr-1 w-[22px] shrink-0" />}
                    </div>
                    <Unfold open={expanded}>
                      <div className="pb-2 pl-11 pr-[46px] max-md:pr-4">
                        {story.each ? (
                          <ul className="divide-y divide-hairline border-t border-hairline">
                            {story.each.map(({ name, at }) => <li key={name} className="flex justify-between gap-6 py-2"><span>{name}</span><span className="tabular-nums text-subtle-foreground"><Clock at={at} /></span></li>)}
                          </ul>
                        ) : (
                          <dl className="divide-y divide-hairline border-t border-hairline">
                            {story.failed ? <div className="flex justify-between gap-6 py-2"><dt className="shrink-0 text-muted-foreground">Why</dt><dd className="text-right">{story.failed}</dd></div> : null}
                            {story.facts.map(([name, value, code]) => <div key={name} className="flex justify-between gap-6 py-2"><dt className="shrink-0 text-muted-foreground">{name}</dt><dd className={cn("min-w-0 break-all text-right", code && "font-mono text-[12px]")}>{value}</dd></div>)}
                          </dl>
                        )}
                      </div>
                    </Unfold>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </ConsolePage>
  );
}
