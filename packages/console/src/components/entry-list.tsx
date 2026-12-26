import { cn } from "@livepeer/ui";
import { ChevronRight } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

import { ArrivingDetail, ArrivingName, ArrivingPortrait, EmptyPortrait } from "./portrait";

type PageLink = ComponentType<{ href: string; className?: string; children: ReactNode }>;

/** A short list of people or things, a line each. For the few that are looked at one by one; a list to compare or scan is a `Table`. */
export function EntryList({ label, empty, children }: { label: string; /** Shown in place of the list, when there is nothing in it. */ empty?: ReactNode; children: ReactNode }) {
  if (empty) return <div className="rounded-card border border-dashed border-input px-6 py-8 text-center text-[13px] text-muted-foreground">{empty}</div>;
  return <ul aria-label={label} className="divide-y divide-hairline overflow-hidden rounded-card border border-hairline bg-card">{children}</ul>;
}

/** Someone's initials, or a picture of what a line is about. */
export function Mark({ children }: { children: ReactNode }) {
  return <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-[12px] font-medium text-muted-foreground [&_svg]:size-4 [&_svg]:stroke-[1.75]">{children}</span>;
}

/** One line: who or what it is, one thing about it, and one more at the end. The whole line opens the rest. */
export function Entry({ id, mark, name, arriving = false, badge, detail, aside, onOpen, link }: {
  /** Marks its picture, so that `lift` can find where to go. */
  id?: string;
  /** Initials, or a picture. Null is a place kept for someone who isn't here yet. */
  mark: ReactNode;
  /** They came since the list was last looked at. */
  arriving?: boolean;
  name: string;
  badge?: ReactNode;
  detail: ReactNode;
  aside: ReactNode;
} & ({ onOpen: () => void; link?: never } | { onOpen?: never; link: { href: string; Link: PageLink } })) {
  const line = "flex w-full items-center gap-3 px-4 py-3 text-left outline-none transition-colors duration-150 hover:bg-hover focus-visible:bg-hover";
  const body = (
    <>
      {mark === null ? <span data-entry={id} className="block size-9 shrink-0 text-subtle-foreground"><EmptyPortrait /></span> : arriving && typeof mark === "string" ? <ArrivingPortrait initials={mark} /> : <Mark>{mark}</Mark>}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-[13px] font-medium leading-[18px] text-foreground"><span className="truncate">{arriving ? <ArrivingName>{name}</ArrivingName> : name}</span>{badge}</span>
        <span className="mt-0.5 block truncate text-[12px] leading-4 text-muted-foreground">{arriving ? <ArrivingDetail>{detail}</ArrivingDetail> : detail}</span>
      </span>
      <span className="shrink-0 text-right text-[13px] leading-[18px] text-muted-foreground">{aside}</span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-subtle-foreground" strokeWidth={1.75} />
    </>
  );
  return <li>{link ? <link.Link href={link.href} className={line}>{body}</link.Link> : <button type="button" className={line} onClick={onOpen}>{body}</button>}</li>;
}

/** What a line leaves out, in the sheet it opens. One that is null isn't shown. */
export function Facts({ facts, more, className }: { facts: ReadonlyArray<readonly [label: string, value: ReactNode]>; /** The page with the rest, as a last line. */ more?: { label: string; href: string; Link: PageLink }; className?: string }) {
  return (
    <div className={cn("divide-y divide-hairline border-y border-hairline text-[13px]", className)}>
      <dl className="divide-y divide-hairline">
        {facts.filter(([, value]) => value !== null).map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-6 py-2.5">
            <dt className="shrink-0 text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words text-right">{value}</dd>
          </div>
        ))}
      </dl>
      {more ? (
        <more.Link href={more.href} className="flex items-center justify-between gap-6 py-2.5 outline-none transition-colors duration-150 hover:text-muted-foreground focus-visible:text-muted-foreground">
          {more.label}
          <ChevronRight aria-hidden className="size-4 shrink-0 text-subtle-foreground" strokeWidth={1.75} />
        </more.Link>
      ) : null}
    </div>
  );
}
